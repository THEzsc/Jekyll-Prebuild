class MarkdownProcessor {
  constructor() {
    this.dropZone = document.getElementById('drop-zone');
    this.processingArea = document.getElementById('processing-area');
    this.resultsArea = document.getElementById('results-area');
    this.statusText = document.getElementById('status-text');
    this.progressFill = document.getElementById('progress-fill');
    this.fileList = document.getElementById('file-list');
    this.resultsList = document.getElementById('results-list');
    this.modal = document.getElementById('input-modal');
    this.form = document.getElementById('article-form');
    
    this.currentFiles = [];
    this.currentFileIndex = 0;
    this.isProcessing = false;
    this.shouldCancel = false;
    
    this.initializeEventListeners();
  }

  initializeEventListeners() {
    // Drag and drop events
    this.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.dropZone.classList.add('hover');
    });

    this.dropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      this.dropZone.classList.remove('hover');
    });

    this.dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      this.dropZone.classList.remove('hover');
      this.handleFileDrop(e);
    });

    // Click to select files
    this.dropZone.addEventListener('click', () => {
      this.openFileDialog();
    });

    // Select Files button
    const selectBtn = this.dropZone.querySelector('.select-btn');
    if (selectBtn) {
      selectBtn.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent drop zone click
        this.openFileDialog();
      });
    }

    // Modal events
    document.getElementById('modal-close').addEventListener('click', () => {
      this.hideModal();
    });

    document.getElementById('form-cancel').addEventListener('click', () => {
      this.hideModal();
    });

    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleFormSubmit();
    });

    // Load website data buttons
    document.getElementById('load-categories').addEventListener('click', () => {
      this.loadWebsiteData('categories');
    });

    document.getElementById('load-tags').addEventListener('click', () => {
      this.loadWebsiteData('tags');
    });

    // Process more files button
    document.getElementById('process-more').addEventListener('click', () => {
      this.resetInterface();
    });

    // Cancel processing button
    document.getElementById('cancel-processing').addEventListener('click', () => {
      this.cancelProcessing();
    });

    // Listen for processing updates from main process
    window.electronAPI.onProcessingUpdate((event, data) => {
      this.updateProgress(data);
    });
  }

  async handleFileDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    
    const files = event.dataTransfer.files;
    const markdownFiles = [];
    
    // Convert FileList to Array and filter markdown files
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.name.toLowerCase().endsWith('.md') || file.name.toLowerCase().endsWith('.markdown')) {
        markdownFiles.push(file.path || file.name);
      }
    }
    
    if (markdownFiles.length === 0) {
      this.showError('未检测到Markdown文件。请拖入.md文件。');
      return;
    }

    this.currentFiles = markdownFiles;
    this.startProcessing();
  }

  async openFileDialog() {
    try {
      const filePaths = await window.electronAPI.openFileDialog();
      if (filePaths && filePaths.length > 0) {
        this.currentFiles = filePaths;
        this.startProcessing();
      }
    } catch (error) {
      this.showError('Failed to open file dialog: ' + error.message);
    }
  }

  startProcessing() {
    this.hideDropZone();
    this.showProcessingArea();
    this.currentFileIndex = 0;
    this.isProcessing = true;
    this.shouldCancel = false;
    this.processNextFile();
  }

  cancelProcessing() {
    this.shouldCancel = true;
    this.isProcessing = false;
    this.statusText.textContent = '处理已取消';
    this.statusText.style.color = '#dc3545';
    
    // Hide cancel button and show reset button
    document.getElementById('cancel-processing').style.display = 'none';
    
    setTimeout(() => {
      this.resetInterface();
    }, 2000);
  }

  async processNextFile() {
    if (this.shouldCancel) {
      this.isProcessing = false;
      return;
    }

    if (this.currentFileIndex >= this.currentFiles.length) {
      this.isProcessing = false;
      this.showResults();
      return;
    }

    const filePath = this.currentFiles[this.currentFileIndex];
    const fileName = filePath.split(/[/\\]/).pop();
    
    // Update progress
    const progress = (this.currentFileIndex / this.currentFiles.length) * 100;
    this.updateProgressBar(progress);
    this.statusText.textContent = `Processing: ${fileName}`;

    // Add file to processing list
    this.addFileToList(fileName, 'processing');

    try {
      // Get auto-generated data from main process
      const results = await window.electronAPI.processMarkdownFiles([filePath]);
      const autoData = results[0]; // Get first result
      
      if (!autoData || !autoData.success) {
        throw new Error(autoData?.error || 'Failed to process file');
      }
      
      // Check if cancelled before showing form
      if (this.shouldCancel) {
        this.isProcessing = false;
        return;
      }
      
      // Show form for manual input
      this.showInputForm(autoData.autoData, fileName);
      
    } catch (error) {
      this.updateFileStatus(fileName, 'error', error.message);
      this.currentFileIndex++;
      this.processNextFile();
    }
  }

  showInputForm(autoData, fileName) {
    // Populate form with auto-generated data
    document.getElementById('title').value = autoData.title || '';
    document.getElementById('categories').value = autoData.categories ? autoData.categories.join(', ') : '';
    document.getElementById('tags').value = autoData.tags ? autoData.tags.join(', ') : '';
    document.getElementById('description').value = autoData.description || '';
    
    // Display file dates
    if (autoData.createdDate) {
      const createdDate = new Date(autoData.createdDate);
      document.getElementById('created-date').textContent = createdDate.toLocaleString('zh-CN');
    }
    
    if (autoData.lastModified) {
      const modifiedDate = new Date(autoData.lastModified);
      document.getElementById('modified-date').textContent = modifiedDate.toLocaleString('zh-CN');
    }
    
    // Set default custom date to last modified
    if (autoData.lastModified) {
      const modifiedDate = new Date(autoData.lastModified);
      const localDateTime = new Date(modifiedDate.getTime() - modifiedDate.getTimezoneOffset() * 60000);
      document.getElementById('customDate').value = localDateTime.toISOString().slice(0, 16);
    }
    
    this.modal.classList.remove('hidden');
  }

  hideModal() {
    this.modal.classList.add('hidden');
  }

  async handleFormSubmit() {
    const formData = new FormData(this.form);
    
    // Helper function to split by both English and Chinese commas
    const splitByCommas = (str) => {
      if (!str) return [];
      return str.split(/[,，]/).map(item => item.trim()).filter(item => item);
    };
    
    const data = {
      title: formData.get('title'),
      categories: splitByCommas(formData.get('categories')),
      tags: splitByCommas(formData.get('tags')),
      description: formData.get('description'),
      customDate: formData.get('customDate')
    };

    const filePath = this.currentFiles[this.currentFileIndex];
    const fileName = filePath.split(/[/\\]/).pop();

    try {
      // Send final processing request with user data
      const results = await window.electronAPI.processMarkdownFiles([filePath], data);
      const result = results[0]; // Get first result
      
      if (!result || !result.success) {
        throw new Error(result?.error || 'Failed to process file');
      }
      
      this.updateFileStatus(fileName, 'success', 'Processed successfully');
      this.hideModal();
      this.currentFileIndex++;
      this.processNextFile();
      
    } catch (error) {
      this.updateFileStatus(fileName, 'error', error.message);
      this.hideModal();
      this.currentFileIndex++;
      this.processNextFile();
    }
  }

  addFileToList(fileName, status) {
    const fileItem = document.createElement('div');
    fileItem.className = 'file-item';
    fileItem.innerHTML = `
      <span class="file-name">${fileName}</span>
      <span class="file-status ${status}">${this.getStatusText(status)}</span>
    `;
    fileItem.dataset.fileName = fileName;
    this.fileList.appendChild(fileItem);
  }

  updateFileStatus(fileName, status, message) {
    const fileItem = this.fileList.querySelector(`[data-file-name="${fileName}"]`);
    if (fileItem) {
      const statusElement = fileItem.querySelector('.file-status');
      statusElement.className = `file-status ${status}`;
      statusElement.textContent = message || this.getStatusText(status);
    }
  }

  getStatusText(status) {
    switch (status) {
      case 'processing': return 'Processing...';
      case 'success': return 'Completed';
      case 'error': return 'Error';
      default: return 'Pending';
    }
  }

  updateProgressBar(percentage) {
    this.progressFill.style.width = `${percentage}%`;
  }

  updateProgress(data) {
    if (data.type === 'progress') {
      this.statusText.textContent = data.message;
    } else if (data.type === 'error') {
      this.showError(data.message);
    } else if (data.type === 'success') {
      this.statusText.textContent = data.message;
      this.statusText.style.color = '#28a745';
    }
  }

  showResults() {
    this.updateProgressBar(100);
    this.statusText.textContent = 'All files processed successfully!';
    
    setTimeout(() => {
      this.processingArea.classList.add('hidden');
      this.resultsArea.classList.remove('hidden');
      
      // Show results summary
      const successCount = this.fileList.querySelectorAll('.file-status.success').length;
      const errorCount = this.fileList.querySelectorAll('.file-status.error').length;
      
      this.resultsList.innerHTML = `
        <div class="result-summary">
          <p><strong>处理完成!</strong></p>
          <p>✅ ${successCount} 个文件处理成功</p>
          ${errorCount > 0 ? `<p>❌ ${errorCount} 个文件处理失败</p>` : ''}
          <div class="output-info">
            <h4>📁 输出文件位置:</h4>
            <p><strong>Markdown文件:</strong> 与原始文件相同目录，文件名格式为 YYYY-MM-DD-文章名.md</p>
            <p><strong>图片文件:</strong> ./[文章名]/ 目录下（使用原始文件名作为文件夹名）</p>
            <p><strong>包含内容:</strong> 原始图片 + 缩略图 (cover-开头)</p>
          </div>
        </div>
      `;
    }, 1000);
  }

  hideDropZone() {
    this.dropZone.classList.add('hidden');
  }

  showProcessingArea() {
    this.processingArea.classList.remove('hidden');
    this.fileList.innerHTML = '';
  }

  resetInterface() {
    this.dropZone.classList.remove('hidden');
    this.processingArea.classList.add('hidden');
    this.resultsArea.classList.add('hidden');
    this.currentFiles = [];
    this.currentFileIndex = 0;
    this.isProcessing = false;
    this.shouldCancel = false;
    this.updateProgressBar(0);
    
    // Reset cancel button
    const cancelBtn = document.getElementById('cancel-processing');
    if (cancelBtn) {
      cancelBtn.style.display = 'block';
    }
    
    // Reset status text color
    this.statusText.style.color = '#666';
  }

  showError(message) {
    this.statusText.textContent = `Error: ${message}`;
    this.statusText.style.color = '#dc3545';
    
    setTimeout(() => {
      this.statusText.style.color = '#666';
    }, 5000);
  }

  async loadWebsiteData(type) {
    const button = document.getElementById(`load-${type}`);
    const originalText = button.textContent;
    
    try {
      button.textContent = '加载中...';
      button.disabled = true;
      
      const data = await window.electronAPI.scrapeWebsiteData();
      
      if (data.success) {
        this.displayWebsiteData(type, data[type]);
      } else {
        this.showError(`加载${type === 'categories' ? '分类' : '标签'}失败: ${data.error}`);
      }
    } catch (error) {
      this.showError(`加载${type === 'categories' ? '分类' : '标签'}失败: ${error.message}`);
    } finally {
      button.textContent = originalText;
      button.disabled = false;
    }
  }

  displayWebsiteData(type, items) {
    const container = document.getElementById(`${type}-selection`);
    const input = document.getElementById(type);
    
    // Clear existing items
    container.innerHTML = '';
    
    if (type === 'categories') {
      // Display categories with hierarchy
      this.displayCategoriesHierarchy(items, container, input);
    } else {
      // Display tags normally
      items.forEach(item => {
        const itemElement = document.createElement('div');
        itemElement.className = 'selection-item';
        itemElement.textContent = item.name;
        itemElement.dataset.name = item.name;
        
        itemElement.addEventListener('click', () => {
          this.toggleSelection(itemElement, input, type);
        });
        
        container.appendChild(itemElement);
      });
    }
    
    // Show the selection grid
    container.classList.remove('hidden');
  }

  displayCategoriesHierarchy(categories, container, input) {
    // Separate parent and child categories
    const parents = categories.filter(cat => cat.level === 0);
    const children = categories.filter(cat => cat.level === 1);
    
    parents.forEach(parent => {
      // Create parent category element
      const parentElement = document.createElement('div');
      parentElement.className = 'selection-item parent-category';
      parentElement.textContent = parent.name;
      parentElement.dataset.name = parent.name;
      
      parentElement.addEventListener('click', () => {
        this.toggleSelection(parentElement, input, 'categories');
      });
      
      container.appendChild(parentElement);
      
      // Add child categories if they exist
      const parentChildren = children.filter(child => child.parent === parent.name);
      if (parentChildren.length > 0) {
        parentChildren.forEach(child => {
          const childElement = document.createElement('div');
          childElement.className = 'selection-item child-category';
          childElement.textContent = `　├ ${child.name}`;
          childElement.dataset.name = child.name;
          
          childElement.addEventListener('click', () => {
            this.toggleSelection(childElement, input, 'categories');
          });
          
          container.appendChild(childElement);
        });
      }
    });
    
    // Add orphaned categories (those without proper hierarchy)
    const orphaned = categories.filter(cat => 
      cat.level === undefined || 
      (cat.level === 1 && !parents.find(p => p.name === cat.parent))
    );
    
    orphaned.forEach(item => {
      const itemElement = document.createElement('div');
      itemElement.className = 'selection-item';
      itemElement.textContent = item.name;
      itemElement.dataset.name = item.name;
      
      itemElement.addEventListener('click', () => {
        this.toggleSelection(itemElement, input, 'categories');
      });
      
      container.appendChild(itemElement);
    });
  }

  toggleSelection(itemElement, input, type) {
    const isSelected = itemElement.classList.contains('selected');
    
    if (isSelected) {
      itemElement.classList.remove('selected');
    } else {
      itemElement.classList.add('selected');
    }
    
    // Update input field with selected items
    const selectedItems = Array.from(
      document.querySelectorAll(`#${type}-selection .selection-item.selected`)
    ).map(item => item.dataset.name);
    
    // Use Chinese comma for better Chinese language support
    input.value = selectedItems.join('，');
  }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new MarkdownProcessor();
});
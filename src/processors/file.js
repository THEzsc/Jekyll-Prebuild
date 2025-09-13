const path = require('path');
const fs = require('fs-extra');

class FileProcessor {
  /**
   * Process filename to Jekyll format: YYYY-MM-DD-filename.md
   * @param {string} filePath - Original file path
   * @returns {Object} - Processed filename information
   */
  static processFilename(filePath) {
    try {
      const stats = fs.statSync(filePath);
      const createdDate = stats.birthtime; // File creation date
      const lastModified = stats.mtime;    // File last modified date
      const originalName = path.basename(filePath, '.md');
      const directory = path.dirname(filePath);
      
      // Format date as YYYY-MM-DD
      const date = new Date(lastModified);
      const datePrefix = date.toISOString().split('T')[0];
      
      // Process filename: replace spaces with hyphens, lowercase, remove special chars
      const processedName = originalName
        .toLowerCase()
        .replace(/\s+/g, '-')           // Replace spaces with hyphens
        .replace(/[^\w\-\u4e00-\u9fa5]/g, '') // Keep only word chars, hyphens, and Chinese chars
        .replace(/-+/g, '-')            // Replace multiple hyphens with single
        .replace(/^-|-$/g, '');         // Remove leading/trailing hyphens
      
      // Create new filename
      const newFilename = `${datePrefix}-${processedName}.md`;
      const newFilePath = path.join(directory, newFilename);
      
      return {
        originalPath: filePath,
        originalName: originalName,
        processedName: processedName,
        datePrefix: datePrefix,
        newFilename: newFilename,
        newFilePath: newFilePath,
        createdDate: createdDate,
        lastModified: lastModified,
        articleName: originalName // Use original filename for image folder naming
      };
    } catch (error) {
      throw new Error(`Failed to process filename: ${error.message}`);
    }
  }

  /**
   * Get file modification date or current date
   * @param {string} filePath - File path
   * @returns {Date} - File modification date
   */
  static getFileDate(filePath) {
    try {
      const stats = fs.statSync(filePath);
      return stats.mtime;
    } catch (error) {
      // If can't get file stats, return current date
      return new Date();
    }
  }

  /**
   * Format date for Jekyll YAML front matter
   * @param {Date} date - Date object
   * @returns {string} - Formatted date string
   */
  static formatDateForYAML(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds} +0800`;
  }

  /**
   * Create assets directory for the article
   * @param {string} articleName - Article name for directory
   * @param {string} baseDir - Base directory for assets
   * @returns {string} - Assets directory path
   */
  static async createAssetsDirectory(articleName, baseDir = './assets/img') {
    const assetsDir = path.join(baseDir, articleName);
    
    try {
      await fs.ensureDir(assetsDir);
      return assetsDir;
    } catch (error) {
      throw new Error(`Failed to create assets directory: ${error.message}`);
    }
  }

  /**
   * Validate markdown file
   * @param {string} filePath - File path to validate
   * @returns {boolean} - True if valid markdown file
   */
  static validateMarkdownFile(filePath) {
    try {
      // Check if file exists
      if (!fs.existsSync(filePath)) {
        return false;
      }

      // Check file extension
      if (!filePath.toLowerCase().endsWith('.md')) {
        return false;
      }

      // Check if file is readable
      fs.accessSync(filePath, fs.constants.R_OK);
      
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Generate title from filename
   * @param {string} filename - Original filename
   * @returns {string} - Generated title
   */
  static generateTitleFromFilename(filename) {
    return filename
      .replace(/[-_]/g, ' ')           // Replace hyphens and underscores with spaces
      .replace(/\b\w/g, l => l.toUpperCase()) // Capitalize first letter of each word
      .trim();
  }

  /**
   * Sanitize filename for cross-platform compatibility
   * @param {string} filename - Filename to sanitize
   * @returns {string} - Sanitized filename
   */
  static sanitizeFilename(filename) {
    // Remove or replace invalid characters for Windows/Mac/Linux
    return filename
      .replace(/[<>:"/\\|?*]/g, '-')   // Replace invalid chars with hyphens
      .replace(/\s+/g, '-')            // Replace spaces with hyphens
      .replace(/-+/g, '-')             // Replace multiple hyphens with single
      .replace(/^-|-$/g, '')           // Remove leading/trailing hyphens
      .toLowerCase();
  }
}

module.exports = FileProcessor;
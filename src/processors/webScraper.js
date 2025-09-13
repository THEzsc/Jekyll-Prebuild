const axios = require('axios');

class WebScraper {
  /**
   * Scrape tags from tzblog.tech/tags/
   * @returns {Array} - Array of tag objects
   */
  static async scrapeTags() {
    try {
      const response = await axios.get('https://tzblog.tech/tags/', {
        timeout: 10000,
        headers: {
          'User-Agent': 'Jekyll-Markdown-Processor/1.0',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });

      const html = response.data;
      const tags = [];

      // Extract content within <div class="content">
      const contentMatch = html.match(/<div class="content">([\s\S]*?)<\/div>/);
      if (contentMatch) {
        const contentHtml = contentMatch[1];
        
        // Extract tags from the actual website structure
        // Pattern: <a class="tag" href="https://tzblog.tech/tags/[tag]/"> [tagname]<span class="text-muted">[count]</span> </a>
        const tagPattern = /<a class="tag" href="https:\/\/tzblog\.tech\/tags\/[^"]*\/">\s*([^<]+)<span class="text-muted">(\d+)<\/span>\s*<\/a>/g;
        let match;
        
        while ((match = tagPattern.exec(contentHtml)) !== null) {
          const tagName = match[1].trim();
          const tagCount = parseInt(match[2]) || 1;
          
          if (tagName && tagName.length > 0) {
            tags.push({
              name: tagName,
              count: tagCount
            });
          }
        }
      }

      // Fallback: Extract specific tags mentioned in the website content if none found
      if (tags.length === 0) {
        const specificTags = [
          '2025年', 'AEB', 'DeepSeek', 'iPhone13Pro', 'ProCam', 'Raw文件', 
          '人生感悟', '军训', '动漫', '学校生活', '年终总结', '影像处理', 
          '成长', '手机摄影', '新年祝福', '新海诚', '无职转生', '疫情', 
          '秒速5厘米', '青春', '音乐', '高三生活', '高中'
        ];
        
        specificTags.forEach(tagName => {
          tags.push({
            name: tagName,
            count: 1
          });
        });
      }

      // Remove duplicates and sort by count (descending) then by name
      const uniqueTags = tags.filter((tag, index, self) => 
        index === self.findIndex(t => t.name === tag.name)
      ).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

      return uniqueTags.length > 0 ? uniqueTags : this.getDefaultTags();

    } catch (error) {
      console.error('Failed to scrape tags:', error.message);
      // Return default tags if scraping fails
      return this.getDefaultTags();
    }
  }

  /**
   * Scrape categories from tzblog.tech/categories/
   * @returns {Array} - Array of category objects
   */
  static async scrapeCategories() {
    try {
      const response = await axios.get('https://tzblog.tech/categories/', {
        timeout: 10000,
        headers: {
          'User-Agent': 'Jekyll-Markdown-Processor/1.0',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });

      const html = response.data;
      const categories = [];

      // Extract content within <div class="content">
      const contentMatch = html.match(/<div class="content">([\s\S]*?)<\/div>/);
      if (contentMatch) {
        const contentHtml = contentMatch[1];
        
        // Parse hierarchical categories structure
        const categoryCards = contentHtml.match(/<div class="card categories">[\s\S]*?<\/div>\s*<!-- \.card -->/g);
        
        if (categoryCards) {
          categoryCards.forEach(cardHtml => {
            // Extract parent category
            const parentMatch = cardHtml.match(/<a href="https:\/\/tzblog\.tech\/categories\/[^"]*\/" class="mx-2">([^<]+)<\/a>/);
            if (parentMatch) {
              const parentName = parentMatch[1].trim();
              
              // Add parent category
              if (!categories.find(cat => cat.name === parentName)) {
                categories.push({
                  name: parentName,
                  count: 1,
                  level: 0,
                  children: []
                });
              }
              
              // Extract child categories from sub-categories section
              const childrenMatch = cardHtml.match(/<div id="l_\d+" class="collapse show"[\s\S]*?<\/div>/);
              if (childrenMatch) {
                const childrenHtml = childrenMatch[0];
                const childPattern = /<a href="https:\/\/tzblog\.tech\/categories\/[^"]*\/" class="mx-2">([^<]+)<\/a>/g;
                let childMatch;
                
                const parent = categories.find(cat => cat.name === parentName);
                
                while ((childMatch = childPattern.exec(childrenHtml)) !== null) {
                  const childName = childMatch[1].trim();
                  
                  if (childName && childName !== parentName) {
                    // Add child category
                    if (!categories.find(cat => cat.name === childName)) {
                      const childCategory = {
                        name: childName,
                        count: 1,
                        level: 1,
                        parent: parentName
                      };
                      categories.push(childCategory);
                      
                      // Add to parent's children array
                      if (parent) {
                        parent.children.push(childName);
                      }
                    }
                  }
                }
              }
            }
          });
        }
        
        // Fallback: extract any remaining categories
        const categoryLinkPattern = /<a href="https:\/\/tzblog\.tech\/categories\/[^"]*\/" class="mx-2">([^<]+)<\/a>/g;
        let match;
        
        while ((match = categoryLinkPattern.exec(contentHtml)) !== null) {
          const categoryName = match[1].trim();
          
          if (categoryName && categoryName.length > 0) {
            // Check if category already exists
            const existingCategory = categories.find(cat => cat.name === categoryName);
            if (!existingCategory) {
              categories.push({
                name: categoryName,
                count: 1,
                level: 0
              });
            }
          }
        }
      }

      // Fallback: use hardcoded categories with hierarchy from the HTML analysis
      const fallbackHierarchy = [
        { name: 'jekyll', level: 0, children: ['update'] },
        { name: 'update', level: 1, parent: 'jekyll' },
        { name: '回忆录', level: 0, children: ['高中生活'] },
        { name: '高中生活', level: 1, parent: '回忆录' },
        { name: '摄影', level: 0 },
        { name: '杂谈', level: 0 }
      ];
      
      fallbackHierarchy.forEach(categoryInfo => {
        const existingCategory = categories.find(cat => cat.name === categoryInfo.name);
        if (!existingCategory) {
          categories.push({
            name: categoryInfo.name,
            count: 1,
            level: categoryInfo.level,
            parent: categoryInfo.parent,
            children: categoryInfo.children || []
          });
        }
      });

      // Remove duplicates and sort
      const uniqueCategories = categories.filter((category, index, self) => 
        index === self.findIndex(c => c.name === category.name)
      ).sort((a, b) => a.name.localeCompare(b.name));

      return uniqueCategories.length > 0 ? uniqueCategories : this.getDefaultCategories();

    } catch (error) {
      console.error('Failed to scrape categories:', error.message);
      // Return default categories if scraping fails
      return this.getDefaultCategories();
    }
  }

  /**
   * Get default tags if scraping fails
   * @returns {Array} - Default tags
   */
  static getDefaultTags() {
    return [
      { name: '2025年', count: 1 },
      { name: 'AEB', count: 1 },
      { name: 'DeepSeek', count: 1 },
      { name: 'iPhone13Pro', count: 1 },
      { name: 'ProCam', count: 1 },
      { name: 'Raw文件', count: 1 },
      { name: '人生感悟', count: 1 },
      { name: '军训', count: 1 },
      { name: '动漫', count: 1 },
      { name: '学校生活', count: 1 },
      { name: '年终总结', count: 1 },
      { name: '影像处理', count: 1 },
      { name: '成长', count: 1 },
      { name: '手机摄影', count: 1 },
      { name: '新年祝福', count: 1 },
      { name: '无职转生', count: 1 },
      { name: '疫情', count: 1 },
      { name: '青春', count: 1 },
      { name: '音乐', count: 1 },
      { name: '高三生活', count: 1 },
      { name: '高中', count: 1 }
    ];
  }

  /**
   * Get default categories if scraping fails
   * @returns {Array} - Default categories
   */
  static getDefaultCategories() {
    return [
      { name: 'jekyll', count: 1, level: 0, children: ['update'] },
      { name: 'update', count: 1, level: 1, parent: 'jekyll' },
      { name: '回忆录', count: 1, level: 0, children: ['高中生活'] },
      { name: '高中生活', count: 1, level: 1, parent: '回忆录' },
      { name: '摄影', count: 1, level: 0 },
      { name: '杂谈', count: 2, level: 0 }
    ];
  }

  /**
   * Scrape both tags and categories
   * @returns {Object} - Object containing tags and categories
   */
  static async scrapeAll() {
    try {
      const [tags, categories] = await Promise.all([
        this.scrapeTags(),
        this.scrapeCategories()
      ]);

      return {
        tags,
        categories,
        success: true
      };
    } catch (error) {
      console.error('Failed to scrape data:', error.message);
      return {
        tags: this.getDefaultTags(),
        categories: this.getDefaultCategories(),
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = WebScraper;

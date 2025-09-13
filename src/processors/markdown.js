const fs = require('fs-extra');
const matter = require('gray-matter');
const { marked } = require('marked');

class MarkdownProcessor {
  /**
   * Parse markdown file and extract content, images, and existing front matter
   * @param {string} filePath - Path to markdown file
   * @returns {Object} - Parsed markdown data
   */
  static async parseMarkdownFile(filePath) {
    try {
      const fileContent = await fs.readFile(filePath, 'utf8');
      
      // Parse front matter and content
      const parsed = matter(fileContent);
      
      // Extract images from content
      const images = this.extractImages(parsed.content);
      
      // Extract first heading as potential title
      const title = this.extractTitle(parsed.content);
      
      // Generate description from first paragraph
      const description = this.generateDescription(parsed.content);
      
      return {
        frontMatter: parsed.data,
        content: parsed.content,
        rawContent: fileContent,
        images: images,
        title: title,
        description: description,
        hasExistingFrontMatter: Object.keys(parsed.data).length > 0
      };
    } catch (error) {
      throw new Error(`Failed to parse markdown file: ${error.message}`);
    }
  }

  /**
   * Extract all images from markdown content
   * @param {string} content - Markdown content
   * @returns {Array} - Array of image objects
   */
  static extractImages(content) {
    const images = [];
    
    // Regex patterns for different image formats
    const patterns = [
      // Standard markdown: ![alt](src)
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      // HTML img tags: <img src="..." alt="...">
      /<img[^>]+src=["']([^"']+)["'][^>]*(?:alt=["']([^"']*)["'])?[^>]*>/gi,
      // Reference style: ![alt][ref]
      /!\[([^\]]*)\]\[([^\]]+)\]/g,
      // Linked images: [![alt](src)](link)
      /\[!\[([^\]]*)\]\(([^)]+)\)\]\(([^)]+)\)/g
    ];

    patterns.forEach((pattern, patternIndex) => {
      let match;
      while ((match = pattern.exec(content)) !== null) {
        const imageObj = {
          fullMatch: match[0],
          alt: match[1] || '',
          src: match[2] || '',
          type: this.getImageType(match[2] || ''),
          isLocal: this.isLocalImage(match[2] || ''),
          isExternal: this.isExternalImage(match[2] || ''),
          position: match.index,
          // For linked images, store the link URL
          linkUrl: patternIndex === 3 ? match[3] : null
        };
        
        images.push(imageObj);
      }
    });

    // Handle reference-style images by finding their definitions
    const refImages = this.extractReferenceImages(content);
    images.push(...refImages);

    // Sort by position in document
    return images.sort((a, b) => a.position - b.position);
  }

  /**
   * Extract reference-style image definitions
   * @param {string} content - Markdown content
   * @returns {Array} - Array of reference image objects
   */
  static extractReferenceImages(content) {
    const refImages = [];
    const refPattern = /^\[([^\]]+)\]:\s*(.+)$/gm;
    
    let match;
    while ((match = refPattern.exec(content)) !== null) {
      // Check if this reference is used by an image
      const refUsagePattern = new RegExp(`!\\[[^\\]]*\\]\\[${match[1]}\\]`, 'g');
      if (refUsagePattern.test(content)) {
        refImages.push({
          fullMatch: match[0],
          alt: match[1],
          src: match[2].trim(),
          type: this.getImageType(match[2].trim()),
          isLocal: this.isLocalImage(match[2].trim()),
          isExternal: this.isExternalImage(match[2].trim()),
          position: match.index,
          isReference: true
        });
      }
    }
    
    return refImages;
  }

  /**
   * Determine image type (local file, external URL, etc.)
   * @param {string} src - Image source
   * @returns {string} - Image type
   */
  static getImageType(src) {
    if (!src) return 'unknown';
    
    if (src.startsWith('http://') || src.startsWith('https://')) {
      return 'external';
    } else if (src.startsWith('data:')) {
      return 'base64';
    } else if (src.startsWith('/')) {
      return 'absolute';
    } else {
      return 'relative';
    }
  }

  /**
   * Check if image is local file
   * @param {string} src - Image source
   * @returns {boolean} - True if local image
   */
  static isLocalImage(src) {
    return !src.startsWith('http://') && !src.startsWith('https://') && !src.startsWith('data:');
  }

  /**
   * Check if image is external URL
   * @param {string} src - Image source
   * @returns {boolean} - True if external image
   */
  static isExternalImage(src) {
    return src.startsWith('http://') || src.startsWith('https://');
  }

  /**
   * Extract title from markdown content (first heading)
   * @param {string} content - Markdown content
   * @returns {string} - Extracted title
   */
  static extractTitle(content) {
    // Try to find first H1 heading
    const h1Match = content.match(/^#\s+(.+)$/m);
    if (h1Match) {
      return h1Match[1].trim();
    }

    // Try to find first H2 heading
    const h2Match = content.match(/^##\s+(.+)$/m);
    if (h2Match) {
      return h2Match[1].trim();
    }

    // Try to find any heading
    const headingMatch = content.match(/^#+\s+(.+)$/m);
    if (headingMatch) {
      return headingMatch[1].trim();
    }

    return '';
  }

  /**
   * Generate description from first paragraph
   * @param {string} content - Markdown content
   * @returns {string} - Generated description
   */
  static generateDescription(content) {
    // Remove front matter if present
    const contentWithoutFrontMatter = content.replace(/^---[\s\S]*?---\n/, '');
    
    // Remove headings and get first paragraph
    const withoutHeadings = contentWithoutFrontMatter.replace(/^#+.*$/gm, '');
    
    // Split into paragraphs and get first non-empty one
    const paragraphs = withoutHeadings.split(/\n\s*\n/).filter(p => p.trim());
    
    if (paragraphs.length === 0) return '';
    
    let firstParagraph = paragraphs[0].trim();
    
    // Remove markdown formatting
    firstParagraph = firstParagraph
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '') // Remove images
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Convert links to text
      .replace(/\*\*([^*]+)\*\*/g, '$1') // Remove bold
      .replace(/\*([^*]+)\*/g, '$1') // Remove italic
      .replace(/`([^`]+)`/g, '$1') // Remove code
      .replace(/\n/g, ' ') // Replace newlines with spaces
      .replace(/\s+/g, ' ') // Normalize spaces
      .trim();
    
    // Limit length
    if (firstParagraph.length > 200) {
      firstParagraph = firstParagraph.substring(0, 197) + '...';
    }
    
    return firstParagraph;
  }

  /**
   * Update image links in markdown content
   * @param {string} content - Original markdown content
   * @param {Array} imageUpdates - Array of image update objects
   * @returns {string} - Updated markdown content
   */
  static updateImageLinks(content, imageUpdates) {
    let updatedContent = content;
    
    // Sort updates by position (descending) to avoid position shifts
    const sortedUpdates = imageUpdates.sort((a, b) => b.position - a.position);
    
    sortedUpdates.forEach(update => {
      updatedContent = updatedContent.replace(update.oldMatch, update.newMatch);
    });
    
    return updatedContent;
  }

  /**
   * Generate new image link for Jekyll format
   * @param {string} articleName - Article name for URL
   * @param {string} imageName - Image filename
   * @returns {string} - New image URL
   */
  static generateJekyllImageUrl(articleName, imageName) {
    return `https://tzblog.tech/assets/img/${articleName}/${imageName}`;
  }

  /**
   * Create updated markdown with new front matter
   * @param {string} content - Original content
   * @param {Object} frontMatter - New front matter data
   * @returns {string} - Complete markdown with front matter
   */
  static createMarkdownWithFrontMatter(content, frontMatter) {
    const yamlString = matter.stringify('', frontMatter);
    const frontMatterOnly = yamlString.replace(/\n\s*$/, ''); // Remove trailing content
    
    // Remove existing front matter from content if present
    const contentWithoutFrontMatter = content.replace(/^---[\s\S]*?---\n?/, '');
    
    return frontMatterOnly + '\n' + contentWithoutFrontMatter;
  }

  /**
   * Extract categories and tags from content (basic implementation)
   * @param {string} content - Markdown content
   * @returns {Object} - Suggested categories and tags
   */
  static suggestCategoriesAndTags(content) {
    // This is a basic implementation - could be enhanced with NLP
    const suggestions = {
      categories: [],
      tags: []
    };

    // Look for common category keywords
    const categoryKeywords = ['技术', '生活', '杂谈', '教程', '笔记', '总结', '分享'];
    const tagKeywords = ['JavaScript', 'Python', 'React', 'Vue', 'Node.js', 'CSS', 'HTML', 'Jekyll', 'Markdown'];
    
    const lowerContent = content.toLowerCase();
    
    categoryKeywords.forEach(keyword => {
      if (lowerContent.includes(keyword.toLowerCase())) {
        suggestions.categories.push(keyword);
      }
    });
    
    tagKeywords.forEach(keyword => {
      if (lowerContent.includes(keyword.toLowerCase())) {
        suggestions.tags.push(keyword);
      }
    });
    
    return suggestions;
  }
}

module.exports = MarkdownProcessor;
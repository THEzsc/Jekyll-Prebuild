const fs = require('fs-extra');
const path = require('path');
const axios = require('axios');
const sharp = require('sharp');
const crypto = require('crypto');
const { URL } = require('url');

class ImageProcessor {
  /**
   * Process all images for an article
   * @param {Array} images - Array of image objects from markdown
   * @param {string} articleName - Article name for folder structure
   * @param {string} baseAssetsDir - Base assets directory
   * @returns {Object} - Processing results
   */
  static async processImages(images, articleName, baseAssetsDir = './') {
    const results = {
      processed: [],
      errors: [],
      coverImage: null,
      imageUpdates: []
    };

    if (images.length === 0) {
      return results;
    }

    // Create article assets directory
    const articleAssetsDir = path.join(baseAssetsDir, articleName);
    await fs.ensureDir(articleAssetsDir);

    // Process each image
    for (let i = 0; i < images.length; i++) {
      const image = images[i];
      
      try {
        const processedImage = await this.processImage(image, articleName, articleAssetsDir);
        results.processed.push(processedImage);
        
        // Set first successfully processed image as cover
        if (i === 0 && processedImage.success) {
          results.coverImage = processedImage;
        }

        // Create image update for markdown content
        if (processedImage.success) {
          results.imageUpdates.push({
            oldMatch: image.fullMatch,
            newMatch: this.createNewImageMarkdown(image.alt, processedImage.newUrl, image.linkUrl),
            position: image.position
          });
        }
        
      } catch (error) {
        results.errors.push({
          image: image,
          error: error.message
        });
      }
    }

    return results;
  }

  /**
   * Process a single image
   * @param {Object} image - Image object
   * @param {string} articleName - Article name
   * @param {string} assetsDir - Assets directory path
   * @returns {Object} - Processing result
   */
  static async processImage(image, articleName, assetsDir) {
    const result = {
      original: image,
      success: false,
      localPath: null,
      newUrl: null,
      thumbnailPath: null,
      thumbnailUrl: null,
      error: null
    };

    try {
      let localImagePath;
      
      if (image.isExternal) {
        // Download external image
        localImagePath = await this.downloadImage(image.src, assetsDir);
      } else if (image.isLocal) {
        // Copy local image
        localImagePath = await this.copyLocalImage(image.src, assetsDir);
      } else {
        throw new Error('Unsupported image type');
      }

      // Generate thumbnail for cover image
      const thumbnailPath = await this.generateThumbnail(localImagePath, assetsDir);
      
      // Create URLs
      const imageName = path.basename(localImagePath);
      const thumbnailName = path.basename(thumbnailPath);
      
      result.localPath = localImagePath;
      result.newUrl = `https://tzblog.tech/assets/img/${articleName}/${imageName}`;
      result.thumbnailPath = thumbnailPath;
      result.thumbnailUrl = `https://tzblog.tech/assets/img/${articleName}/${thumbnailName}`;
      result.success = true;
      
    } catch (error) {
      result.error = error.message;
    }

    return result;
  }

  /**
   * Download external image
   * @param {string} imageUrl - External image URL
   * @param {string} assetsDir - Assets directory
   * @returns {string} - Local file path
   */
  static async downloadImage(imageUrl, assetsDir) {
    try {
      // Validate URL
      const url = new URL(imageUrl);
      
      // Get file extension from URL or default to jpg
      let extension = path.extname(url.pathname) || '.jpg';
      if (!extension.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
        extension = '.jpg';
      }
      
      // Generate filename based on URL hash to avoid duplicates
      const urlHash = crypto.createHash('md5').update(imageUrl).digest('hex');
      const filename = `image-${urlHash}${extension}`;
      const localPath = path.join(assetsDir, filename);
      
      // Check if file already exists
      if (await fs.pathExists(localPath)) {
        console.log(`Image already exists, skipping download: ${filename}`);
        return localPath;
      }
      
      // Download image
      const response = await axios({
        method: 'GET',
        url: imageUrl,
        responseType: 'stream',
        timeout: 30000, // 30 seconds timeout
        headers: {
          'User-Agent': 'Jekyll-Markdown-Processor/1.0'
        }
      });

      // Save to file
      const writer = fs.createWriteStream(localPath);
      response.data.pipe(writer);

      return new Promise((resolve, reject) => {
        writer.on('finish', () => resolve(localPath));
        writer.on('error', reject);
      });
      
    } catch (error) {
      throw new Error(`Failed to download image: ${error.message}`);
    }
  }

  /**
   * Copy local image to assets directory
   * @param {string} imagePath - Local image path
   * @param {string} assetsDir - Assets directory
   * @returns {string} - New local file path
   */
  static async copyLocalImage(imagePath, assetsDir) {
    try {
      // Resolve relative paths
      const resolvedPath = path.resolve(imagePath);
      
      if (!await fs.pathExists(resolvedPath)) {
        throw new Error(`Image file not found: ${imagePath}`);
      }

      const filename = path.basename(resolvedPath);
      const newPath = path.join(assetsDir, filename);
      
      // Copy file
      await fs.copy(resolvedPath, newPath);
      
      return newPath;
      
    } catch (error) {
      throw new Error(`Failed to copy local image: ${error.message}`);
    }
  }

  /**
   * Generate thumbnail for cover image
   * @param {string} imagePath - Original image path
   * @param {string} assetsDir - Assets directory
   * @returns {string} - Thumbnail file path
   */
  static async generateThumbnail(imagePath, assetsDir) {
    try {
      const originalName = path.basename(imagePath, path.extname(imagePath));
      const thumbnailName = `cover-${originalName}.jpg`;
      const thumbnailPath = path.join(assetsDir, thumbnailName);
      
      // Generate thumbnail using Sharp
      await sharp(imagePath)
        .resize(800, 400, {
          fit: 'cover',
          position: 'center'
        })
        .jpeg({
          quality: 85,
          progressive: true
        })
        .toFile(thumbnailPath);
      
      return thumbnailPath;
      
    } catch (error) {
      throw new Error(`Failed to generate thumbnail: ${error.message}`);
    }
  }

  /**
   * Optimize image (resize and compress)
   * @param {string} imagePath - Image path
   * @param {Object} options - Optimization options
   * @returns {string} - Optimized image path
   */
  static async optimizeImage(imagePath, options = {}) {
    const {
      maxWidth = 1200,
      maxHeight = 800,
      quality = 85,
      format = 'jpeg'
    } = options;

    try {
      const optimizedPath = imagePath.replace(/\.[^.]+$/, `-optimized.${format}`);
      
      let pipeline = sharp(imagePath);
      
      // Get image metadata
      const metadata = await pipeline.metadata();
      
      // Resize if necessary
      if (metadata.width > maxWidth || metadata.height > maxHeight) {
        pipeline = pipeline.resize(maxWidth, maxHeight, {
          fit: 'inside',
          withoutEnlargement: true
        });
      }
      
      // Apply format and quality
      if (format === 'jpeg') {
        pipeline = pipeline.jpeg({ quality, progressive: true });
      } else if (format === 'png') {
        pipeline = pipeline.png({ quality });
      } else if (format === 'webp') {
        pipeline = pipeline.webp({ quality });
      }
      
      await pipeline.toFile(optimizedPath);
      
      return optimizedPath;
      
    } catch (error) {
      throw new Error(`Failed to optimize image: ${error.message}`);
    }
  }

  /**
   * Create new markdown image syntax
   * @param {string} alt - Alt text
   * @param {string} url - New image URL
   * @param {string} linkUrl - Optional link URL for linked images
   * @returns {string} - New markdown image syntax
   */
  static createNewImageMarkdown(alt, url, linkUrl = null) {
    const imageMarkdown = `![${alt}](${url})`;
    return linkUrl ? `[${imageMarkdown}](${linkUrl})` : imageMarkdown;
  }

  /**
   * Get image dimensions
   * @param {string} imagePath - Image file path
   * @returns {Object} - Image dimensions
   */
  static async getImageDimensions(imagePath) {
    try {
      const metadata = await sharp(imagePath).metadata();
      return {
        width: metadata.width,
        height: metadata.height,
        format: metadata.format
      };
    } catch (error) {
      throw new Error(`Failed to get image dimensions: ${error.message}`);
    }
  }

  /**
   * Validate image file
   * @param {string} imagePath - Image file path
   * @returns {boolean} - True if valid image
   */
  static async validateImage(imagePath) {
    try {
      await sharp(imagePath).metadata();
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get supported image formats
   * @returns {Array} - Array of supported formats
   */
  static getSupportedFormats() {
    return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'tiff', 'svg'];
  }

  /**
   * Clean up temporary files
   * @param {Array} filePaths - Array of file paths to clean up
   */
  static async cleanupTempFiles(filePaths) {
    for (const filePath of filePaths) {
      try {
        if (await fs.pathExists(filePath)) {
          await fs.remove(filePath);
        }
      } catch (error) {
        console.warn(`Failed to cleanup temp file ${filePath}: ${error.message}`);
      }
    }
  }
}

module.exports = ImageProcessor;
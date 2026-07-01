document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const refreshBtn = document.getElementById('refresh-btn');
  const refreshIcon = refreshBtn.querySelector('.icon-spin-target');
  const statusText = document.getElementById('status-text');
  const loadingSpinner = document.getElementById('loading-spinner');
  const errorContainer = document.getElementById('error-container');
  const errorMessage = document.getElementById('error-message');
  const retryBtn = document.getElementById('retry-btn');
  const emptyContainer = document.getElementById('empty-container');
  const notesContainer = document.getElementById('notes-container');
  
  // Modal Elements
  const tweetModal = document.getElementById('tweet-modal');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const tweetPreviewText = document.getElementById('tweet-preview-text');
  const tweetCharCount = document.getElementById('tweet-char-count');
  const tweetCopyBtn = document.getElementById('tweet-copy-btn');
  const tweetShareBtn = document.getElementById('tweet-share-btn');
  
  // Toast Elements
  const toastNotification = document.getElementById('toast-notification');
  const toastMessage = document.getElementById('toast-message');

  // State
  let releaseNotes = [];
  let activeTweetText = '';
  let activeTweetUrl = '';

  // Allowed HTML elements for sanitization
  const ALLOWED_TAGS = ['p', 'code', 'a', 'em', 'strong', 'ul', 'li', 'br', 'span', 'pre', 'div'];

  // Initialize
  fetchReleaseNotes();

  // Event Listeners
  refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
  retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
  modalCloseBtn.addEventListener('click', closeComposer);
  
  // Close modal when clicking overlay
  tweetModal.addEventListener('click', (e) => {
    if (e.target === tweetModal) {
      closeComposer();
    }
  });

  // Close modal on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !tweetModal.classList.contains('hidden')) {
      closeComposer();
    }
  });

  // Handle manual edits to the tweet text
  tweetPreviewText.addEventListener('input', () => {
    updateCharCounter();
  });

  tweetCopyBtn.addEventListener('click', copyTweetToClipboard);
  tweetShareBtn.addEventListener('click', postToX);

  /**
   * Fetches the BigQuery release notes from Flask API.
   * @param {boolean} forceRefresh - If true, requests feed bypass cache
   */
  async function fetchReleaseNotes(forceRefresh = false) {
    showLoading(true);
    let url = '/api/release-notes';
    if (forceRefresh) {
      url += '?refresh=true';
    }

    try {
      const response = await fetch(url);
      const result = await response.json();

      if (result.status === 'success') {
        releaseNotes = result.data;
        renderFeed(releaseNotes);
        
        // Update status text
        const dateStr = new Date().toLocaleTimeString();
        statusText.textContent = `Last updated: ${dateStr}`;
      } else {
        showError(result.message || 'An error occurred while parsing the feed.');
      }
    } catch (err) {
      console.error('Network error fetching release notes:', err);
      showError('Unable to connect to the server. Please check if the Flask server is running.');
    } finally {
      showLoading(false);
    }
  }

  /**
   * Shows/hides loading UI state
   */
  function showLoading(isLoading) {
    if (isLoading) {
      loadingSpinner.classList.remove('hidden');
      notesContainer.classList.add('hidden');
      errorContainer.classList.add('hidden');
      emptyContainer.classList.add('hidden');
      refreshBtn.disabled = true;
      refreshIcon.classList.add('icon-spin');
    } else {
      loadingSpinner.classList.add('hidden');
      refreshBtn.disabled = false;
      refreshIcon.classList.remove('icon-spin');
    }
  }

  /**
   * Shows error state UI
   */
  function showError(msg) {
    errorMessage.textContent = msg;
    errorContainer.classList.remove('hidden');
    notesContainer.classList.add('hidden');
    emptyContainer.classList.add('hidden');
  }

  /**
   * Safely parses entry HTML and splits it by <h3> sections.
   * Enables granular item classification and rendering.
   */
  function splitReleaseItems(entry) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(entry.content, 'text/html');
    const items = [];
    
    let currentType = 'General';
    let currentElements = [];
    
    // Iterate through children to split on <h3> boundaries
    const children = Array.from(doc.body.children);
    
    children.forEach(child => {
      if (child.tagName === 'H3') {
        if (currentElements.length > 0) {
          items.push({
            type: currentType,
            elements: [...currentElements],
            date: entry.date,
            link: entry.link
          });
          currentElements = [];
        }
        currentType = child.textContent.trim();
      } else {
        currentElements.push(child);
      }
    });
    
    // Append last block
    if (currentElements.length > 0 || items.length === 0) {
      items.push({
        type: currentType,
        elements: currentElements,
        date: entry.date,
        link: entry.link
      });
    }
    
    return items;
  }

  /**
   * Safely clones DOM node, keeping only allowed tags/attributes to mitigate XSS.
   */
  function sanitizeAndCloneNode(node) {
    // Handle text nodes
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.nodeValue);
    }
    
    // Handle element nodes
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tagName = node.tagName.toLowerCase();
      
      // If the tag is not allowed, strip it but preserve internal text
      if (!ALLOWED_TAGS.includes(tagName)) {
        const fragment = document.createDocumentFragment();
        node.childNodes.forEach(child => {
          fragment.appendChild(sanitizeAndCloneNode(child));
        });
        return fragment;
      }
      
      const clone = document.createElement(tagName);
      
      // Strict URL Sanitization for anchor elements
      if (tagName === 'a') {
        const href = node.getAttribute('href');
        if (href && (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('/'))) {
          let safeHref = href;
          if (href.startsWith('/')) {
            safeHref = 'https://docs.cloud.google.com' + href;
          }
          clone.setAttribute('href', safeHref);
          clone.setAttribute('target', '_blank');
          clone.setAttribute('rel', 'noopener noreferrer');
        } else {
          clone.setAttribute('href', '#');
        }
      }
      
      // Recursively process child nodes
      node.childNodes.forEach(child => {
        clone.appendChild(sanitizeAndCloneNode(child));
      });
      
      return clone;
    }
    
    return document.createTextNode('');
  }

  /**
   * Renders the parsed release notes into the UI
   */
  function renderFeed(entries) {
    // Clear container securely
    notesContainer.replaceChildren();
    
    if (!entries || entries.length === 0) {
      emptyContainer.classList.remove('hidden');
      notesContainer.classList.add('hidden');
      return;
    }

    entries.forEach(entry => {
      // Create date group wrapper
      const dateGroup = document.createElement('section');
      dateGroup.className = 'date-group';
      
      // Create date header
      const dateHeader = document.createElement('div');
      dateHeader.className = 'date-header';
      
      const dateTitle = document.createElement('span');
      dateTitle.textContent = entry.date;
      dateHeader.appendChild(dateTitle);
      dateGroup.appendChild(dateHeader);
      
      // Parse elements into individual updates (Features, Changes, etc.)
      const items = splitReleaseItems(entry);
      
      items.forEach(item => {
        const card = document.createElement('div');
        card.className = 'update-card';
        
        // Card Header Meta
        const cardHeader = document.createElement('div');
        cardHeader.className = 'card-header-meta';
        
        // Badge
        const badge = document.createElement('span');
        const typeNormalized = item.type.toLowerCase();
        badge.className = `badge badge-${typeNormalized}`;
        
        // Map common release note types to badges
        if (typeNormalized.includes('feature')) {
          badge.className = 'badge badge-feature';
        } else if (typeNormalized.includes('change')) {
          badge.className = 'badge badge-change';
        } else if (typeNormalized.includes('deprecation')) {
          badge.className = 'badge badge-deprecation';
        } else {
          badge.className = 'badge badge-general';
        }
        badge.textContent = item.type;
        cardHeader.appendChild(badge);
        
        // Card actions (Share button)
        const cardActions = document.createElement('div');
        cardActions.className = 'card-actions';
        
        const shareBtn = document.createElement('button');
        shareBtn.className = 'btn-card-action';
        shareBtn.setAttribute('title', 'Share on X');
        shareBtn.setAttribute('aria-label', 'Share update on X/Twitter');
        
        // SVG Icon for X
        const shareIcon = new DOMParser().parseFromString(
          `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
          </svg>`,
          'image/svg+xml'
        ).documentElement;
        
        shareBtn.appendChild(shareIcon);
        cardActions.appendChild(shareBtn);
        cardHeader.appendChild(cardActions);
        card.appendChild(cardHeader);
        
        // Card Content
        const cardContent = document.createElement('div');
        cardContent.className = 'card-content';
        
        // Safely append content elements
        item.elements.forEach(element => {
          const sanitized = sanitizeAndCloneNode(element);
          cardContent.appendChild(sanitized);
        });
        
        card.appendChild(cardContent);
        dateGroup.appendChild(card);
        
        // Setup Tweet Action Listener
        shareBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openComposer(item, cardContent.textContent);
        });
      });
      
      notesContainer.appendChild(dateGroup);
    });

    notesContainer.classList.remove('hidden');
  }

  /**
   * Formats and opens the Tweet Preview Composer
   * @param {Object} item - Release note item structure
   * @param {string} rawText - Raw text representation of note contents
   */
  function openComposer(item, rawText) {
    activeTweetUrl = item.link || 'https://docs.cloud.google.com/bigquery/docs/release-notes';
    
    // Clean up text spacing and formatting
    const cleanedText = rawText
      .replace(/\s+/g, ' ')
      .trim();

    // Enforce Twitter character budgeting (280 limit)
    // Twitter counts links as 23 characters regardless of length.
    const urlBudget = 23;
    const headerText = `BigQuery Update (${item.date} - ${item.type}):\n`;
    const footerText = `\n\nRelease note: `;
    
    // Overhead = header characters + footer labels + 23 characters for link representation
    const overhead = headerText.length + footerText.length + urlBudget;
    const remainingTextBudget = 280 - overhead;
    
    let summaryText = cleanedText;
    if (summaryText.length > remainingTextBudget) {
      summaryText = summaryText.substring(0, remainingTextBudget - 3) + '...';
    }

    // Assemble the complete draft tweet text for local preview
    activeTweetText = `${headerText}${summaryText}${footerText}${activeTweetUrl}`;
    
    // Display in modal textarea
    tweetPreviewText.value = activeTweetText;
    
    // Display and update char count
    updateCharCounter();
    
    // Open Modal
    tweetModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden'; // Stop background scrolling
    tweetPreviewText.focus();
  }

  /**
   * Close composer modal
   */
  function closeComposer() {
    tweetModal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  /**
   * Calculates actual length of tweet respecting Twitter URL shortening lengths
   */
  function calculateActualTweetLength(text) {
    // Replace the URL inside the text with a 23-char proxy to represent t.co shortening
    if (!activeTweetUrl) return text.length;
    
    // Escape regex characters of url
    const escapedUrl = activeTweetUrl.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(escapedUrl, 'g');
    
    // Temporarily replace url with a 23 character mock to count accurately
    const mockShortUrl = 'x'.repeat(23);
    const replacedText = text.replace(regex, mockShortUrl);
    
    return replacedText.length;
  }

  /**
   * Updates character counts dynamically in the modal UI
   */
  function updateCharCounter() {
    const text = tweetPreviewText.value;
    const currentLength = calculateActualTweetLength(text);
    
    tweetCharCount.textContent = `${currentLength} / 280`;
    
    if (currentLength > 280) {
      tweetCharCount.classList.add('error-count');
      tweetShareBtn.disabled = true;
    } else {
      tweetCharCount.classList.remove('error-count');
      tweetShareBtn.disabled = false;
    }
  }

  /**
   * Copy drafted text to clipboard
   */
  function copyTweetToClipboard() {
    const text = tweetPreviewText.value;
    navigator.clipboard.writeText(text)
      .then(() => {
        showToast('Draft copied to clipboard!');
      })
      .catch(err => {
        console.error('Failed to copy to clipboard:', err);
        showToast('Failed to copy text. Please select and copy manually.');
      });
  }

  /**
   * Redirects browser to official Twitter web intent for posting
   */
  function postToX() {
    const text = tweetPreviewText.value;
    const currentLength = calculateActualTweetLength(text);
    
    if (currentLength > 280) {
      showToast('Tweet is too long! Please shorten it below 280 characters.');
      return;
    }

    const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
    closeComposer();
  }

  /**
   * Displays temporary notification toasts
   */
  function showToast(msg) {
    toastMessage.textContent = msg;
    toastNotification.classList.add('show');
    toastNotification.classList.remove('hidden');
    
    setTimeout(() => {
      toastNotification.classList.remove('show');
      setTimeout(() => {
        toastNotification.classList.add('hidden');
      }, 300);
    }, 2500);
  }
});

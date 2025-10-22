const searchBtn = document.getElementById('search-btn');
const exportBtn = document.getElementById('export-btn');
const queryInput = document.getElementById('query');
const contentTypeSelect = document.getElementById('content-type');
const resultsDiv = document.getElementById('results');
const loadingText = document.getElementById('loading');

let currentResults = [];
let aiSession = null;

// Initialize Chrome's Built-in AI
async function initAI() {
  try {
    if ('ai' in window && 'languageModel' in window.ai) {
      const capabilities = await window.ai.languageModel.capabilities();
      if (capabilities.available === 'readily') {
        aiSession = await window.ai.languageModel.create();
        console.log('Chrome AI initialized successfully');
      }
    }
  } catch (error) {
    console.log('Chrome AI not available:', error);
  }
}

// Initialize AI when popup opens
initAI();

searchBtn.addEventListener('click', async () => {
  const query = queryInput.value.trim();
  const contentType = contentTypeSelect.value;
  
  if (!query) {
    resultsDiv.innerHTML = '<div class="error">Please enter a topic to search.</div>';
    return;
  }
  
  resultsDiv.innerHTML = '';
  loadingText.style.display = 'block';
  searchBtn.disabled = true;
  currentResults = [];
  
  try {
    // Fetch from multiple real sources based on content type
    let fetchPromises = [];
    
    if (contentType === 'all' || contentType === 'paper') {
      fetchPromises.push(fetchArXiv(query));
      fetchPromises.push(fetchOpenAlex(query));
    }
    
    if (contentType === 'all' || contentType === 'tutorial') {
      fetchPromises.push(fetchGitHub(query));
      fetchPromises.push(fetchYouTube(query));
    }
    
    if (contentType === 'all' || contentType === 'article') {
      fetchPromises.push(fetchArticles(query));
    }
    
    if (contentType === 'all' || contentType === 'dataset') {
      fetchPromises.push(fetchDatasets(query));
    }
    
    const results = await Promise.allSettled(fetchPromises);
    
    // Collect all successful results
    let allResults = [];
    results.forEach(result => {
      if (result.status === 'fulfilled' && result.value) {
        allResults = allResults.concat(result.value);
      }
    });
    
    currentResults = allResults.slice(0, 20);
    
    loadingText.style.display = 'none';
    displayResults(currentResults);
    
  } catch (error) {
    loadingText.style.display = 'none';
    resultsDiv.innerHTML = `<div class="error">Error fetching results: ${error.message}</div>`;
  }
  
  searchBtn.disabled = false;
});

async function fetchArXiv(query) {
  try {
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=5&sortBy=relevance&sortOrder=descending`;
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`ArXiv API error: ${response.status}`);
    }
    
    const text = await response.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, 'application/xml');
    const entries = xml.querySelectorAll('entry');
    
    const results = [];
    entries.forEach(entry => {
      const titleEl = entry.querySelector('title');
      const summaryEl = entry.querySelector('summary');
      const linkEl = entry.querySelector('link[title="pdf"]') || entry.querySelector('link[type="text/html"]');
      
      if (titleEl && linkEl) {
        results.push({
          title: titleEl.textContent.trim().replace(/\s+/g, ' '),
          url: linkEl.getAttribute('href'),
          description: summaryEl ? summaryEl.textContent.trim().replace(/\s+/g, ' ').substring(0, 150) + '...' : 'Research paper from ArXiv',
          source: 'ArXiv',
          type: 'paper'
        });
      }
    });
    
    return results;
  } catch (error) {
    console.error('ArXiv fetch error:', error);
    return [];
  }
}

async function fetchGitHub(query) {
  try {
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=5`;
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/vnd.github.v3+json'
      }
    });
    
    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    const results = [];
    if (data.items) {
      data.items.forEach(repo => {
        results.push({
          title: repo.full_name,
          url: repo.html_url,
          description: (repo.description || 'Open source repository on GitHub').substring(0, 150),
          source: 'GitHub',
          type: 'tutorial'
        });
      });
    }
    
    return results;
  } catch (error) {
    console.error('GitHub fetch error:', error);
    return [];
  }
}

async function fetchOpenAlex(query) {
  try {
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per_page=5&sort=cited_by_count:desc`;
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`OpenAlex API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    const results = [];
    if (data.results) {
      data.results.forEach(work => {
        if (work.title) {
          const url = work.doi || work.primary_location?.landing_page_url || `https://openalex.org/${work.id}`;
          results.push({
            title: work.title,
            url: url,
            description: `Published ${work.publication_year || 'N/A'} • Citations: ${work.cited_by_count || 0}`,
            source: 'OpenAlex',
            type: 'paper'
          });
        }
      });
    }
    
    return results;
  } catch (error) {
    console.error('OpenAlex fetch error:', error);
    return [];
  }
}

async function fetchYouTube(query) {
  try {
    let enhancedQueries = [];
    
    // Use Chrome's Built-in AI to generate better search queries
    if (aiSession) {
      try {
        const prompt = `Given the research topic "${query}", generate 3 specific YouTube search queries that would find the highest quality educational tutorials and explanations. Focus on:
1. Adding relevant educational keywords
2. Targeting beginner to advanced content
3. Including popular course/tutorial terms

Return ONLY the search queries, one per line, no numbering or extra text.`;
        
        const aiResponse = await aiSession.prompt(prompt);
        const queries = aiResponse.split('\n').filter(q => q.trim()).slice(0, 3);
        
        if (queries.length > 0) {
          enhancedQueries = queries.map(q => q.trim().replace(/^[-•*]\s*/, ''));
        }
      } catch (aiError) {
        console.log('AI query enhancement failed:', aiError);
      }
    }
    
    // If AI didn't work or isn't available, use default queries
    if (enhancedQueries.length === 0) {
      enhancedQueries = [
        `${query} tutorial`,
        `${query} explained`,
        `learn ${query}`
      ];
    }
    
    const results = [];
    
    // Create multiple YouTube search links with AI-enhanced queries
    enhancedQueries.forEach((enhancedQuery, index) => {
      results.push({
        title: `🎥 ${enhancedQuery}`,
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(enhancedQuery)}&sp=CAMSAhAB`,
        description: aiSession ? 'AI-optimized search for highly-rated educational content' : 'Search for highly-rated educational tutorials',
        source: 'YouTube',
        type: 'tutorial'
      });
    });
    
    return results;
  } catch (error) {
    console.error('YouTube fetch error:', error);
    // Fallback
    return [{
      title: `🎥 Search "${query}" tutorials on YouTube`,
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' tutorial')}&sp=CAMSAhAB`,
      description: 'Browse highly-rated educational tutorials',
      source: 'YouTube',
      type: 'tutorial'
    }];
  }
}

async function fetchArticles(query) {
  try {
    const results = [];
    
    // Use AI to generate article search suggestions if available
    let searchTerms = [query];
    
    if (aiSession) {
      try {
        const prompt = `For the topic "${query}", suggest 2 specific search terms that would find quality articles and blog posts. Return only the search terms, one per line.`;
        const aiResponse = await aiSession.prompt(prompt);
        const terms = aiResponse.split('\n').filter(q => q.trim()).slice(0, 2);
        if (terms.length > 0) {
          searchTerms = terms.map(t => t.trim().replace(/^[-•*]\s*/, ''));
        }
      } catch (aiError) {
        console.log('AI article enhancement failed:', aiError);
      }
    }
    
    // Create curated article search links
    searchTerms.forEach(term => {
      // Medium articles
      results.push({
        title: `📄 ${term} - Medium Articles`,
        url: `https://medium.com/search?q=${encodeURIComponent(term)}`,
        description: 'Quality technical articles and insights from industry experts',
        source: 'Medium',
        type: 'article'
      });
      
      // Dev.to articles
      results.push({
        title: `📄 ${term} - Dev Community`,
        url: `https://dev.to/search?q=${encodeURIComponent(term)}`,
        description: 'Developer articles, tutorials, and community discussions',
        source: 'DEV.to',
        type: 'article'
      });
    });
    
    // Towards Data Science
    if (query.toLowerCase().match(/data|ml|ai|machine|learning|neural|deep/)) {
      results.push({
        title: `📄 ${query} - Towards Data Science`,
        url: `https://towardsdatascience.com/search?q=${encodeURIComponent(query)}`,
        description: 'Data science and machine learning articles',
        source: 'Towards Data Science',
        type: 'article'
      });
    }
    
    return results.slice(0, 5);
  } catch (error) {
    console.error('Articles fetch error:', error);
    return [{
      title: `📄 Search "${query}" articles`,
      url: `https://medium.com/search?q=${encodeURIComponent(query)}`,
      description: 'Browse quality articles on Medium',
      source: 'Medium',
      type: 'article'
    }];
  }
}

async function fetchDatasets(query) {
  try {
    const results = [];
    
    // Kaggle Datasets
    results.push({
      title: `📊 ${query} - Kaggle Datasets`,
      url: `https://www.kaggle.com/search?q=${encodeURIComponent(query)}`,
      description: 'Public datasets from the Kaggle community',
      source: 'Kaggle',
      type: 'dataset'
    });
    
    // Google Dataset Search
    results.push({
      title: `📊 ${query} - Google Dataset Search`,
      url: `https://datasetsearch.research.google.com/search?query=${encodeURIComponent(query)}`,
      description: 'Search millions of datasets from across the web',
      source: 'Google Dataset Search',
      type: 'dataset'
    });
    
    // Hugging Face Datasets
    results.push({
      title: `📊 ${query} - Hugging Face Datasets`,
      url: `https://huggingface.co/datasets?search=${encodeURIComponent(query)}`,
      description: 'ML and NLP datasets from the Hugging Face community',
      source: 'Hugging Face',
      type: 'dataset'
    });
    
    // UCI Machine Learning Repository
    results.push({
      title: `📊 ${query} - UCI ML Repository`,
      url: `https://archive.ics.uci.edu/datasets`,
      description: 'Classic machine learning datasets',
      source: 'UCI',
      type: 'dataset'
    });
    
    // Data.gov
    results.push({
      title: `📊 ${query} - Data.gov`,
      url: `https://catalog.data.gov/dataset?q=${encodeURIComponent(query)}`,
      description: 'Open government datasets',
      source: 'Data.gov',
      type: 'dataset'
    });
    
    return results;
  } catch (error) {
    console.error('Datasets fetch error:', error);
    return [{
      title: `📊 Search "${query}" datasets`,
      url: `https://www.kaggle.com/search?q=${encodeURIComponent(query)}`,
      description: 'Browse datasets on Kaggle',
      source: 'Kaggle',
      type: 'dataset'
    }];
  }
}

function displayResults(results) {
  if (results.length === 0) {
    resultsDiv.innerHTML = '<div class="error">No results found. Try a different search term or check your internet connection.</div>';
    return;
  }
  
  let html = '';
  
  // Add AI indicator if available
  if (aiSession) {
    html += '<div style="color: #00ffae; font-size: 0.85rem; margin-bottom: 10px; padding: 8px; background: rgba(0, 255, 174, 0.1); border-radius: 5px;">✨ Enhanced with Chrome Built-in AI</div>';
  }
  
  results.forEach((result, index) => {
    const safeTitle = escapeHtml(result.title);
    const safeDesc = escapeHtml(result.description);
    const safeUrl = escapeHtml(result.url);
    
    html += `
      <div class="result-item">
        <div class="result-title">${index + 1}. ${safeTitle}</div>
        <a href="${safeUrl}" target="_blank" class="result-link">${result.source} - Open Link</a>
        <div class="result-desc">${safeDesc}</div>
      </div>
    `;
  });
  
  resultsDiv.innerHTML = html;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

exportBtn.addEventListener('click', () => {
  if (currentResults.length === 0) {
    alert('No results to export! Search first.');
    return;
  }
  
  let content = 'ResearchStack Export\n';
  content += '====================\n\n';
  content += `Search Query: ${queryInput.value}\n`;
  content += `Date: ${new Date().toLocaleString()}\n`;
  content += `AI-Enhanced: ${aiSession ? 'Yes' : 'No'}\n\n`;
  
  currentResults.forEach((result, index) => {
    content += `${index + 1}. ${result.title}\n`;
    content += `Source: ${result.source}\n`;
    content += `URL: ${result.url}\n`;
    content += `Description: ${result.description}\n`;
    content += '\n---\n\n';
  });
  
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `researchstack_${Date.now()}.txt`;
  a.click();
  URL.revokeObjectURL(url);
});

// Allow Enter key to search
queryInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    searchBtn.click();
  }
});
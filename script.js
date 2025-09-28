// Global variables
let currentAnalysisData = [];
let currentCharts = {};
let sessionStats = {
    totalSessions: 0,
    companiesTracked: new Set(),
    startTime: Date.now(),
    recentActivity: []
};

// Navigation functionality
document.addEventListener('DOMContentLoaded', function() {
    // Initialize navigation
    initializeNavigation();
    
    // Initialize settings
    loadSettings();
    
    // Update session stats
    updateSessionStats();
    
    // Initialize enhanced features
    createProgressIndicator();
    initializeSmartSearch();
    addQuickActions();
});

function initializeNavigation() {
    const navButtons = document.querySelectorAll('.nav-btn');
    const sections = document.querySelectorAll('.content-section');
    
    navButtons.forEach(button => {
        button.addEventListener('click', (e) => {
            e.preventDefault();
            const targetSection = button.dataset.section;
            
            // Update active nav button
            navButtons.forEach(btn => btn.classList.remove('active'));
            button.classList.add('active');
            
            // Show target section
            sections.forEach(section => section.classList.remove('active'));
            document.getElementById(`${targetSection}-section`).classList.add('active');
            
            // Special actions for specific sections
            if (targetSection === 'analytics') {
                updateAnalyticsData();
            }
        });
    });
}

// FIXED: Enhanced analyze function with proper chart rendering
document.getElementById('analyzeBtn').addEventListener('click', async () => {
    const companyInput = document.getElementById('companyInput').value;
    const resultsDiv = document.getElementById('results');
    const loadingSpinner = document.getElementById('loadingSpinner');
    const analyzeBtn = document.getElementById('analyzeBtn');
    const overallStats = document.getElementById('overallStats');

    const companies = companyInput.split(',').map(company => company.trim()).filter(company => company !== '');

    if (companies.length === 0) {
        resultsDiv.innerHTML = '<div class="error-message"><i class="fas fa-exclamation-triangle"></i> Please enter at least one company name.</div>';
        return;
    }

    // Show progress indicator
    showSkeletonLoader();
    updateProgress(1, 0, 'Starting analysis...');
    
    overallStats.style.display = 'none';
    analyzeBtn.disabled = true;
    loadingSpinner.style.display = 'block';

    const allResults = [];
    currentAnalysisData = [];
    
    for (let i = 0; i < companies.length; i++) {
        const company = companies[i];
        const progress = ((i + 1) / companies.length) * 100;
        
        try {
            updateProgress(2, progress * 0.3, `Analyzing ${company}...`);
            
            const response = await fetch(`http://127.0.0.1:5000/analyze?company=${company}`);
            
            updateProgress(3, progress * 0.6, `Processing ${company} data...`);
            
            const data = await response.json();

            if (response.status !== 200) {
                allResults.push(createErrorCard(company, data.error));
            } else {
                allResults.push(createCompanyAnalysisCard(data));
                currentAnalysisData.push(data);
                sessionStats.companiesTracked.add(company);
                
                updateProgress(4, progress * 0.9, `Generating ${company} visualizations...`);
            }
        } catch (error) {
            allResults.push(createErrorCard(company, error.message));
        }
    }
    
    updateProgress(4, 100, 'Finalizing results...');
    
    // Update session stats
    sessionStats.totalSessions++;
    sessionStats.recentActivity.unshift({
        timestamp: new Date().toLocaleString(),
        companies: companies.join(', '),
        type: 'Analysis'
    });
    
    if (sessionStats.recentActivity.length > 10) {
        sessionStats.recentActivity = sessionStats.recentActivity.slice(0, 10);
    }
    
    // Update overall statistics
    if (currentAnalysisData.length > 0) {
        updateOverallStats(currentAnalysisData);
        overallStats.style.display = 'grid';
    }
    
    resultsDiv.innerHTML = allResults.join('');
    loadingSpinner.style.display = 'none';
    
    // FIXED: Render charts and word clouds after DOM is updated with proper delay
    setTimeout(() => {
        currentAnalysisData.forEach(data => {
            if (data.stock_data && data.stock_data.length > 0) {
                renderChart(data.ticker, data.stock_data, data.historical_sentiments);
            }
            if (data.word_frequencies && data.word_frequencies.length > 0) {
                renderWordCloud(data.ticker, data.word_frequencies);
            }
        });
        
        // Add enhanced features
        addSparklines();
        addEnhancedTooltips();
        addExportButtons();
        
        // Hide progress and enable button
        document.getElementById('analysisProgress').style.display = 'none';
        analyzeBtn.disabled = false;
    }, 1000); // Increased delay to ensure DOM is ready
});

function createErrorCard(company, error) {
    return `
        <div class="company-analysis">
            <div class="company-header">
                <h2 class="company-title">${company}</h2>
            </div>
            <div class="error-message">
                <i class="fas fa-exclamation-triangle"></i>
                Error: ${error}
            </div>
        </div>
    `;
}

function createCompanyAnalysisCard(data) {
    const signalClass = getSignalClass(data.market_signal);
    const sentimentClass = getSentimentClass(data.average_sentiment);
    
    let newsHtml = '';
    if (data.news_articles && data.news_articles.length > 0) {
        newsHtml = `
            <div class="news-section">
                <h3 class="news-title">
                    <i class="fas fa-newspaper"></i>
                    Latest Market News
                </h3>
                <div class="news-grid">
                    ${data.news_articles.slice(0, 5).map(article => `
                        <div class="news-article">
                            <h4 class="news-article-title">
                                <a href="${article.url}" target="_blank">${article.title}</a>
                            </h4>
                            <p class="news-article-description">${article.description}</p>
                            <div class="news-meta">
                                <div class="sentiment-score ${getSentimentClass(article.sentiment_scores.compound)}">
                                    <i class="fas fa-heart-pulse"></i>
                                    Sentiment: ${article.sentiment_scores.compound.toFixed(2)}
                                </div>
                                ${article.key_entities && article.key_entities.length > 0 ? 
                                    `<div class="entities-list">
                                        <i class="fas fa-tags"></i> ${article.key_entities.slice(0, 3).join(', ')}
                                    </div>` : ''}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    return `
        <div class="company-analysis" data-ticker="${data.ticker}">
            <div class="company-header">
                <h2 class="company-title">${data.company} (${data.ticker})</h2>
                <div class="market-signal ${signalClass}">
                    ${data.market_signal}
                </div>
                <div class="watchlist-actions">
                    <button class="watchlist-btn" onclick="addToWatchlist('${data.company}')">
                        <i class="fas fa-star"></i> Add to Watchlist
                    </button>
                </div>
            </div>
            
            <div class="metrics-grid">
                <div class="metric-item">
                    <div class="metric-value ${sentimentClass}">${data.average_sentiment.toFixed(3)}</div>
                    <div class="metric-label">Avg Sentiment Score</div>
                </div>
                <div class="metric-item">
                    <div class="metric-value">${data.news_articles ? data.news_articles.length : 0}</div>
                    <div class="metric-label">News Articles</div>
                </div>
                <div class="metric-item">
                    <div class="metric-value">${data.most_recent_price_change > 0 ? '+' : ''}${data.most_recent_price_change}</div>
                    <div class="metric-label">Price Change</div>
                </div>
                <div class="metric-item">
                    <div class="metric-value">${data.word_frequencies ? data.word_frequencies.length : 0}</div>
                    <div class="metric-label">Key Terms</div>
                </div>
            </div>

            <div class="charts-grid">
                <div class="chart-container">
                    <div class="chart-header">
                        <h3 class="chart-title">Stock Price & Sentiment Trend</h3>
                        <button class="export-chart-btn" data-chart="${data.ticker}" data-type="stock">
                            <i class="fas fa-download"></i>
                        </button>
                    </div>
                    <canvas id="stockChart-${data.ticker}" width="400" height="200"></canvas>
                </div>
                <div class="word-cloud-container">
                    <div class="chart-header">
                        <h3 class="chart-title">Market Keywords</h3>
                        <button class="export-chart-btn" data-chart="${data.ticker}" data-type="wordcloud">
                            <i class="fas fa-download"></i>
                        </button>
                    </div>
                    <div id="wordCloud-${data.ticker}" style="width: 100%; height: 320px;"></div>
                </div>
            </div>

            ${newsHtml}
        </div>
    `;
}

// FIXED: Watchlist functionality
function addToWatchlist(company) {
    let watchlist = JSON.parse(localStorage.getItem('stocksense-watchlist') || '[]');
    
    if (!watchlist.includes(company)) {
        watchlist.push(company);
        localStorage.setItem('stocksense-watchlist', JSON.stringify(watchlist));
        showNotification(`${company} added to watchlist!`, 'success');
        
        // Update button state
        const button = event.target.closest('.watchlist-btn');
        button.innerHTML = '<i class="fas fa-check"></i> In Watchlist';
        button.classList.add('in-watchlist');
        button.disabled = true;
    } else {
        showNotification(`${company} is already in your watchlist`, 'info');
    }
}

function removeFromWatchlist(company) {
    let watchlist = JSON.parse(localStorage.getItem('stocksense-watchlist') || '[]');
    watchlist = watchlist.filter(c => c !== company);
    localStorage.setItem('stocksense-watchlist', JSON.stringify(watchlist));
    showNotification(`${company} removed from watchlist`, 'success');
}

function analyzeWatchlist() {
    const watchlist = JSON.parse(localStorage.getItem('stocksense-watchlist') || '[]');
    if (watchlist.length > 0) {
        document.getElementById('companyInput').value = watchlist.join(', ');
        document.getElementById('analyzeBtn').click();
    } else {
        showNotification('No companies in your watchlist. Add some companies first!', 'info');
    }
}

// FIXED: Compare mode functionality
let compareMode = false;
let selectedCompaniesForComparison = [];

window.compareMode = function() {
    compareMode = !compareMode;
    document.body.classList.toggle('comparison-mode', compareMode);
    
    if (compareMode) {
        showNotification('Comparison mode enabled. Select companies to compare.', 'info');
        addComparisonControls();
    } else {
        showNotification('Comparison mode disabled', 'info');
        removeComparisonControls();
        selectedCompaniesForComparison = [];
    }
};

function addComparisonControls() {
    // Add selection checkboxes to each company analysis card
    document.querySelectorAll('.company-analysis').forEach(card => {
        if (!card.querySelector('.comparison-checkbox')) {
            const ticker = card.dataset.ticker;
            const checkbox = document.createElement('div');
            checkbox.className = 'comparison-checkbox';
            checkbox.innerHTML = `
                <label class="comparison-label">
                    <input type="checkbox" onchange="toggleComparisonSelection('${ticker}')" />
                    <span>Select for Comparison</span>
                </label>
            `;
            card.querySelector('.company-header').appendChild(checkbox);
        }
    });
    
    // Add comparison controls
    if (!document.getElementById('comparisonControls')) {
        const controlsHtml = `
            <div id="comparisonControls" class="comparison-controls">
                <button onclick="executeComparison()" class="compare-btn" disabled>
                    <i class="fas fa-balance-scale"></i> Compare Selected
                </button>
                <button onclick="clearComparison()" class="clear-btn">
                    <i class="fas fa-times"></i> Clear Selection
                </button>
            </div>
        `;
        document.querySelector('.main-container').insertAdjacentHTML('beforeend', controlsHtml);
    }
}

function removeComparisonControls() {
    document.querySelectorAll('.comparison-checkbox').forEach(el => el.remove());
    const controls = document.getElementById('comparisonControls');
    if (controls) controls.remove();
}

function toggleComparisonSelection(ticker) {
    const index = selectedCompaniesForComparison.indexOf(ticker);
    if (index > -1) {
        selectedCompaniesForComparison.splice(index, 1);
    } else {
        selectedCompaniesForComparison.push(ticker);
    }
    
    // Update compare button state
    const compareBtn = document.querySelector('.compare-btn');
    if (compareBtn) {
        compareBtn.disabled = selectedCompaniesForComparison.length < 2;
        compareBtn.textContent = `Compare Selected (${selectedCompaniesForComparison.length})`;
    }
}

function executeComparison() {
    if (selectedCompaniesForComparison.length < 2) {
        showNotification('Please select at least 2 companies to compare', 'error');
        return;
    }
    
    const comparisonData = currentAnalysisData.filter(data => 
        selectedCompaniesForComparison.includes(data.ticker)
    );
    
    // Create comparison view
    createComparisonView(comparisonData);
}

function createComparisonView(comparisonData) {
    const comparisonHtml = `
        <div class="comparison-view">
            <div class="comparison-header">
                <h2>Company Comparison</h2>
                <button onclick="closeComparison()" class="close-comparison">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            
            <div class="comparison-grid">
                <div class="comparison-chart-container">
                    <h3>Sentiment Comparison</h3>
                    <canvas id="comparisonSentimentChart"></canvas>
                </div>
                
                <div class="comparison-metrics">
                    <h3>Key Metrics</h3>
                    <table class="comparison-table">
                        <thead>
                            <tr>
                                <th>Company</th>
                                <th>Sentiment</th>
                                <th>Articles</th>
                                <th>Signal</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${comparisonData.map(data => `
                                <tr>
                                    <td>${data.company}</td>
                                    <td class="${getSentimentClass(data.average_sentiment)}">
                                        ${data.average_sentiment.toFixed(3)}
                                    </td>
                                    <td>${data.news_articles ? data.news_articles.length : 0}</td>
                                    <td class="${getSignalClass(data.market_signal)}">
                                        ${data.market_signal.replace(/[🟢🔴🟡]/g, '').trim()}
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `;
    
    // Show comparison view
    const modal = document.createElement('div');
    modal.className = 'comparison-modal';
    modal.innerHTML = comparisonHtml;
    document.body.appendChild(modal);
    
    // Render comparison chart
    setTimeout(() => {
        renderComparisonChart(comparisonData);
    }, 100);
}

function renderComparisonChart(comparisonData) {
    const ctx = document.getElementById('comparisonSentimentChart');
    if (!ctx) return;
    
    new Chart(ctx.getContext('2d'), {
        type: 'bar',
        data: {
            labels: comparisonData.map(data => data.company),
            datasets: [{
                label: 'Average Sentiment',
                data: comparisonData.map(data => data.average_sentiment),
                backgroundColor: comparisonData.map(data => {
                    if (data.average_sentiment > 0.1) return '#4ade80';
                    if (data.average_sentiment < -0.1) return '#f87171';
                    return '#fbbf24';
                }),
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            scales: {
                y: {
                    beginAtZero: true,
                    min: -1,
                    max: 1
                }
            }
        }
    });
}

function closeComparison() {
    const modal = document.querySelector('.comparison-modal');
    if (modal) modal.remove();
}

function clearComparison() {
    selectedCompaniesForComparison = [];
    document.querySelectorAll('.comparison-checkbox input[type="checkbox"]').forEach(cb => {
        cb.checked = false;
    });
    const compareBtn = document.querySelector('.compare-btn');
    if (compareBtn) {
        compareBtn.disabled = true;
        compareBtn.innerHTML = '<i class="fas fa-balance-scale"></i> Compare Selected';
    }
}

function addExportButtons() {
    document.querySelectorAll('.export-chart-btn').forEach(button => {
        button.addEventListener('click', function() {
            const chartId = this.dataset.chart;
            const chartType = this.dataset.type;
            showExportModal(chartId, chartType);
        });
    });
}

function showExportModal(chartId, chartType) {
    const modal = document.getElementById('exportModal');
    modal.style.display = 'block';
    modal.dataset.chartId = chartId;
    modal.dataset.chartType = chartType;
}

// Modal functionality
document.getElementById('exportModal').addEventListener('click', function(e) {
    if (e.target.classList.contains('modal-close') || e.target.id === 'exportModal') {
        this.style.display = 'none';
    }
});

document.querySelectorAll('.export-option').forEach(button => {
    button.addEventListener('click', function() {
        const format = this.dataset.format;
        const modal = document.getElementById('exportModal');
        const chartId = modal.dataset.chartId;
        const chartType = modal.dataset.chartType;
        
        exportChart(chartId, chartType, format);
        modal.style.display = 'none';
    });
});

function exportChart(chartId, chartType, format) {
    if (chartType === 'stock' && currentCharts[`stockChart-${chartId}`]) {
        const chart = currentCharts[`stockChart-${chartId}`];
        const canvas = chart.canvas;
        
        if (format === 'png' || format === 'jpg') {
            const link = document.createElement('a');
            link.download = `${chartId}-stock-chart.${format}`;
            link.href = canvas.toDataURL(`image/${format}`);
            link.click();
        } else if (format === 'svg') {
            alert('SVG export requires additional library. Exporting as PNG instead.');
            const link = document.createElement('a');
            link.download = `${chartId}-stock-chart.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
        }
    } else if (chartType === 'wordcloud') {
        const wordCloudElement = document.getElementById(`wordCloud-${chartId}`);
        // Since we don't have html2canvas, we'll create a simple text export
        const wordData = Array.from(wordCloudElement.querySelectorAll('.word-item')).map(el => ({
            word: el.dataset.word,
            frequency: el.dataset.freq
        }));
        
        const textContent = wordData.map(item => `${item.word}: ${item.frequency}`).join('\n');
        const blob = new Blob([textContent], { type: 'text/plain' });
        const link = document.createElement('a');
        link.download = `${chartId}-keywords.txt`;
        link.href = URL.createObjectURL(blob);
        link.click();
    }
}

// Analytics section functions
function updateAnalyticsData() {
    document.getElementById('totalSessions').textContent = sessionStats.totalSessions;
    document.getElementById('companiesTracked').textContent = sessionStats.companiesTracked.size;
    
    const avgTime = Date.now() - sessionStats.startTime;
    document.getElementById('avgResponseTime').textContent = `${Math.round(avgTime / sessionStats.totalSessions) || 0}ms`;
    
    updateRecentActivity();
}

function updateRecentActivity() {
    const activityList = document.getElementById('recentActivity');
    
    if (sessionStats.recentActivity.length === 0) {
        activityList.innerHTML = '<p class="no-activity">No recent analysis activity</p>';
        return;
    }
    
    activityList.innerHTML = sessionStats.recentActivity.map(activity => `
        <div class="activity-item">
            <div class="activity-time">${activity.timestamp}</div>
            <div class="activity-description">${activity.type}: ${activity.companies}</div>
        </div>
    `).join('');
}

// Export functionality for analytics section
document.getElementById('exportJSON').addEventListener('click', function() {
    exportData('json');
});

document.getElementById('exportCSV').addEventListener('click', function() {
    exportData('csv');
});

document.getElementById('exportPDF').addEventListener('click', function() {
    exportData('pdf');
});

function exportData(format) {
    if (currentAnalysisData.length === 0) {
        alert('No analysis data available to export. Please run an analysis first.');
        return;
    }
    
    const timestamp = new Date().toISOString().split('T')[0];
    
    switch (format) {
        case 'json':
            exportJSON(timestamp);
            break;
        case 'csv':
            exportCSV(timestamp);
            break;
        case 'pdf':
            exportPDF(timestamp);
            break;
    }
}

function exportJSON(timestamp) {
    const dataStr = JSON.stringify(currentAnalysisData, null, 2);
    const dataBlob = new Blob([dataStr], {type: 'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(dataBlob);
    link.download = `stocksense-analysis-${timestamp}.json`;
    link.click();
}

function exportCSV(timestamp) {
    const headers = ['Company', 'Ticker', 'Average Sentiment', 'Market Signal', 'Articles Count', 'Price Change'];
    const rows = currentAnalysisData.map(data => [
        data.company,
        data.ticker,
        data.average_sentiment.toFixed(3),
        data.market_signal.replace(/[🟢🔴🟡]/g, '').trim(),
        data.news_articles ? data.news_articles.length : 0,
        data.most_recent_price_change
    ]);
    
    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    const dataBlob = new Blob([csvContent], {type: 'text/csv'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(dataBlob);
    link.download = `stocksense-analysis-${timestamp}.csv`;
    link.click();
}

function exportPDF(timestamp) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    doc.setFontSize(20);
    doc.text('StockSense Pro Analysis Report', 20, 30);
    doc.setFontSize(12);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 20, 45);
    
    let yPosition = 60;
    
    currentAnalysisData.forEach((data, index) => {
        if (yPosition > 250) {
            doc.addPage();
            yPosition = 20;
        }
        
        doc.setFontSize(16);
        doc.text(`${data.company} (${data.ticker})`, 20, yPosition);
        yPosition += 10;
        
        doc.setFontSize(12);
        doc.text(`Sentiment Score: ${data.average_sentiment.toFixed(3)}`, 20, yPosition);
        yPosition += 8;
        doc.text(`Market Signal: ${data.market_signal.replace(/[🟢🔴🟡]/g, '').trim()}`, 20, yPosition);
        yPosition += 8;
        doc.text(`News Articles: ${data.news_articles ? data.news_articles.length : 0}`, 20, yPosition);
        yPosition += 15;
    });
    
    doc.save(`stocksense-analysis-${timestamp}.pdf`);
}

// Settings functionality
function loadSettings() {
    const settings = JSON.parse(localStorage.getItem('stocksense-settings') || '{}');
    
    if (settings.theme) {
        document.getElementById('themeSelect').value = settings.theme;
        applyTheme(settings.theme);
    }
    
    if (settings.animations !== undefined) {
        document.getElementById('animationsToggle').checked = settings.animations;
    }
    
    if (settings.notifications !== undefined) {
        document.getElementById('notificationsToggle').checked = settings.notifications;
    }
    
    if (settings.sentimentAlerts !== undefined) {
        document.getElementById('sentimentAlerts').checked = settings.sentimentAlerts;
    }
    
    if (settings.maxArticles) {
        document.getElementById('maxArticles').value = settings.maxArticles;
        document.getElementById('maxArticlesValue').textContent = settings.maxArticles;
    }
    
    if (settings.cacheTimeout) {
        document.getElementById('cacheTimeout').value = settings.cacheTimeout;
        document.getElementById('cacheTimeoutValue').textContent = settings.cacheTimeout;
    }
}

// Settings event listeners
document.getElementById('themeSelect').addEventListener('change', function() {
    applyTheme(this.value);
});

document.getElementById('maxArticles').addEventListener('input', function() {
    document.getElementById('maxArticlesValue').textContent = this.value;
});

document.getElementById('cacheTimeout').addEventListener('input', function() {
    document.getElementById('cacheTimeoutValue').textContent = this.value;
});

document.getElementById('saveSettings').addEventListener('click', function() {
    const settings = {
        theme: document.getElementById('themeSelect').value,
        animations: document.getElementById('animationsToggle').checked,
        notifications: document.getElementById('notificationsToggle').checked,
        sentimentAlerts: document.getElementById('sentimentAlerts').checked,
        maxArticles: document.getElementById('maxArticles').value,
        cacheTimeout: document.getElementById('cacheTimeout').value
    };
    
    localStorage.setItem('stocksense-settings', JSON.stringify(settings));
    showNotification('Settings saved successfully!', 'success');
});

document.getElementById('clearCache').addEventListener('click', function() {
    sessionStorage.clear();
    showNotification('Cache cleared successfully!', 'success');
});

document.getElementById('resetSettings').addEventListener('click', function() {
    localStorage.removeItem('stocksense-settings');
    location.reload();
});

function applyTheme(theme) {
    document.body.className = theme === 'light' ? 'light-theme' : '';
}

function showNotification(message, type) {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.remove();
    }, 3000);
}

function updateSessionStats() {
    setInterval(() => {
        if (document.getElementById('analytics-section').classList.contains('active')) {
            updateAnalyticsData();
        }
    }, 5000);
}

// Utility functions
function getSignalClass(signal) {
    if (signal.includes('BUY') || signal.includes('Upward')) return 'signal-buy';
    if (signal.includes('SELL') || signal.includes('Downward')) return 'signal-sell';
    return 'signal-hold';
}

function getSentimentClass(sentiment) {
    if (sentiment > 0.1) return 'sentiment-positive';
    if (sentiment < -0.1) return 'sentiment-negative';
    return 'sentiment-neutral';
}

function updateOverallStats(allData) {
    const totalAnalyzed = allData.length;
    const totalArticles = allData.reduce((sum, data) => sum + (data.news_articles ? data.news_articles.length : 0), 0);
    const avgSentiment = allData.reduce((sum, data) => sum + data.average_sentiment, 0) / totalAnalyzed;
    const buySignals = allData.filter(data => data.market_signal.includes('BUY') || data.market_signal.includes('Upward')).length;

    document.getElementById('totalAnalyzed').textContent = totalAnalyzed;
    document.getElementById('totalArticles').textContent = totalArticles;
    document.getElementById('avgSentiment').textContent = avgSentiment.toFixed(3);
    document.getElementById('buySignals').textContent = buySignals;

    const sentimentIcon = document.getElementById('avgSentimentIcon');
    sentimentIcon.className = 'stat-icon ' + (avgSentiment > 0.1 ? 'positive' : avgSentiment < -0.1 ? 'negative' : 'neutral');
}

function renderChart(ticker, stock_data, historical_sentiments) {
    const canvas = document.getElementById(`stockChart-${ticker}`);
    if (!canvas) {
        console.warn(`Canvas element stockChart-${ticker} not found`);
        return;
    }
    
    const ctx = canvas.getContext('2d');
    
    if (currentCharts[`stockChart-${ticker}`]) {
        currentCharts[`stockChart-${ticker}`].destroy();
    }

    if (!stock_data || stock_data.length === 0) {
        console.warn(`No stock data available for ${ticker}`);
        return;
    }

    const dates = stock_data.map(item => item.Date);
    const prices = stock_data.map(item => item.Close);

    const sentimentDates = Object.keys(historical_sentiments || {}).sort();
    const sentimentScores = sentimentDates.map(date => historical_sentiments[date]);

    currentCharts[`stockChart-${ticker}`] = new Chart(ctx, {
        type: 'line',
        data: {
            labels: dates,
            datasets: [
                {
                    label: `${ticker} Stock Price`,
                    data: prices,
                    borderColor: '#00d4aa',
                    backgroundColor: 'rgba(0, 212, 170, 0.1)',
                    tension: 0.4,
                    yAxisID: 'y-price',
                    fill: true
                },
                {
                    label: `Sentiment Score`,
                    data: sentimentScores,
                    borderColor: '#60a5fa',
                    backgroundColor: 'rgba(96, 165, 250, 0.1)',
                    tension: 0.4,
                    yAxisID: 'y-sentiment',
                    fill: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: {
                        color: '#ffffff'
                    }
                }
            },
            interaction: {
                mode: 'index',
                intersect: false,
            },
            scales: {
                x: {
                    ticks: { color: '#a0aec0' },
                    grid: { color: 'rgba(255, 255, 255, 0.1)' }
                },
                'y-price': {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    ticks: { color: '#00d4aa' },
                    grid: { color: 'rgba(0, 212, 170, 0.1)' }
                },
                'y-sentiment': {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    ticks: { color: '#60a5fa' },
                    grid: { drawOnChartArea: false },
                    min: -1,
                    max: 1
                }
            }
        }
    });
}

function renderWordCloud(ticker, word_frequencies) {
    const element = document.getElementById(`wordCloud-${ticker}`);
    if (!element) {
        console.warn(`Word cloud element wordCloud-${ticker} not found`);
        return;
    }

    element.innerHTML = '';

    if (!word_frequencies || word_frequencies.length === 0) {
        element.innerHTML = '<div class="no-data-message"><i class="fas fa-exclamation-circle"></i><p>No keyword data available</p></div>';
        return;
    }

    renderHTMLWordCloud(element, word_frequencies);
}

function renderHTMLWordCloud(element, word_frequencies) {
    const maxFreq = Math.max(...word_frequencies.map(item => item[1]));
    const minFreq = Math.min(...word_frequencies.map(item => item[1]));
    
    const wordElements = word_frequencies.slice(0, 25).map(([word, freq], index) => {
        const normalizedSize = ((freq - minFreq) / (maxFreq - minFreq)) * 24 + 14;
        const colors = ['#00d4aa', '#4ade80', '#60a5fa', '#a78bfa', '#f472b6', '#fbbf24'];
        const color = colors[index % colors.length];
        
        return `<span class="word-item" 
                     style="font-size: ${normalizedSize}px; color: ${color};"
                     data-word="${word}" data-freq="${freq}">
                    ${word}
                </span>`;
    }).join('');
    
    element.innerHTML = `<div class="html-word-cloud">${wordElements}</div>`;
    
    element.querySelectorAll('.word-item').forEach(item => {
        item.addEventListener('mouseenter', function() {
            this.style.transform = 'scale(1.2)';
            this.style.textShadow = '0 0 10px currentColor';
        });
        item.addEventListener('mouseleave', function() {
            this.style.transform = 'scale(1)';
            this.style.textShadow = 'none';
        });
    });
}

function showSkeletonLoader() {
    const resultsDiv = document.getElementById('results');
    resultsDiv.innerHTML = `
        <div class="skeleton-container">
            <div class="skeleton-card">
                <div class="skeleton-header">
                    <div class="skeleton-line skeleton-title"></div>
                    <div class="skeleton-badge"></div>
                </div>
                <div class="skeleton-metrics">
                    <div class="skeleton-metric"></div>
                    <div class="skeleton-metric"></div>
                    <div class="skeleton-metric"></div>
                    <div class="skeleton-metric"></div>
                </div>
                <div class="skeleton-charts">
                    <div class="skeleton-chart"></div>
                    <div class="skeleton-chart"></div>
                </div>
            </div>
        </div>
    `;
}

function initializeSmartSearch() {
    const input = document.getElementById('companyInput');
    const suggestions = ['Apple', 'Microsoft', 'Amazon', 'Tesla', 'Google', 'Meta', 'Netflix', 'NVIDIA', 'Walmart', 'Pfizer'];
    
    const suggestionsDiv = document.createElement('div');
    suggestionsDiv.className = 'search-suggestions';
    suggestionsDiv.id = 'searchSuggestions';
    input.parentNode.appendChild(suggestionsDiv);
    
    input.addEventListener('input', function() {
        const value = this.value.toLowerCase();
        if (value.length < 2) {
            suggestionsDiv.style.display = 'none';
            return;
        }
        
        const matches = suggestions.filter(company => 
            company.toLowerCase().includes(value)
        );
        
        if (matches.length > 0) {
            suggestionsDiv.innerHTML = matches.map(match => 
                `<div class="suggestion-item" data-company="${match}">
                    <i class="fas fa-building"></i>
                    ${match}
                </div>`
            ).join('');
            suggestionsDiv.style.display = 'block';
            
            suggestionsDiv.querySelectorAll('.suggestion-item').forEach(item => {
                item.addEventListener('click', function() {
                    input.value = this.dataset.company;
                    suggestionsDiv.style.display = 'none';
                    input.focus();
                });
            });
        } else {
            suggestionsDiv.style.display = 'none';
        }
    });
    
    document.addEventListener('click', function(e) {
        if (!input.contains(e.target) && !suggestionsDiv.contains(e.target)) {
            suggestionsDiv.style.display = 'none';
        }
    });
}

function createProgressIndicator() {
    const progressHTML = `
        <div id="analysisProgress" class="progress-container" style="display: none;">
            <div class="progress-bar">
                <div class="progress-fill"></div>
            </div>
            <div class="progress-text">Analyzing companies...</div>
            <div class="progress-steps">
                <span class="step" data-step="1">Fetching News</span>
                <span class="step" data-step="2">Analyzing Sentiment</span>
                <span class="step" data-step="3">Getting Stock Data</span>
                <span class="step" data-step="4">Generating Insights</span>
            </div>
        </div>
    `;
    
    document.querySelector('.search-section').insertAdjacentHTML('afterend', progressHTML);
}

function updateProgress(step, percentage, text) {
    const progressContainer = document.getElementById('analysisProgress');
    if (!progressContainer) return;
    
    const progressFill = progressContainer.querySelector('.progress-fill');
    const progressText = progressContainer.querySelector('.progress-text');
    const steps = progressContainer.querySelectorAll('.step');
    
    progressContainer.style.display = 'block';
    progressFill.style.width = percentage + '%';
    progressText.textContent = text;
    
    steps.forEach((stepEl, index) => {
        if (index < step) {
            stepEl.classList.add('completed');
        } else if (index === step - 1) {
            stepEl.classList.add('active');
        }
    });
}

function addSparklines() {
    if (currentAnalysisData.length === 0) return;
    
    currentAnalysisData.forEach(data => {
        if (data.stock_data && data.stock_data.length > 1) {
            const prices = data.stock_data.slice(-7).map(item => item.Close);
            const sparklineHTML = createSparkline(prices, data.ticker);
            
            const companyHeader = document.querySelector(`[data-ticker="${data.ticker}"] .company-header`);
            if (companyHeader && !companyHeader.querySelector('.sparkline-container')) {
                companyHeader.insertAdjacentHTML('beforeend', sparklineHTML);
            }
        }
    });
}

function createSparkline(data, ticker) {
    const max = Math.max(...data);
    const min = Math.min(...data);
    const range = max - min;
    
    const points = data.map((value, index) => {
        const x = (index / (data.length - 1)) * 60;
        const y = 20 - ((value - min) / range) * 20;
        return `${x},${y}`;
    }).join(' ');
    
    const trend = data[data.length - 1] > data[0] ? 'up' : 'down';
    const color = trend === 'up' ? '#4ade80' : '#f87171';
    
    return `
        <div class="sparkline-container">
            <svg width="60" height="20" class="sparkline">
                <polyline points="${points}" 
                         stroke="${color}" 
                         stroke-width="1.5" 
                         fill="none"/>
            </svg>
            <i class="fas fa-arrow-${trend === 'up' ? 'up' : 'down'}" 
               style="color: ${color}; font-size: 0.8rem; margin-left: 0.5rem;"></i>
        </div>
    `;
}

function addEnhancedTooltips() {
    document.querySelectorAll('.sentiment-score').forEach(element => {
        const scoreText = element.textContent;
        const match = scoreText.match(/(-?\d+\.?\d*)/);
        if (match) {
            const score = parseFloat(match[1]);
            let explanation = '';
            
            if (score > 0.3) explanation = 'Very Positive - Strong bullish sentiment';
            else if (score > 0.1) explanation = 'Positive - Mild bullish sentiment';
            else if (score < -0.3) explanation = 'Very Negative - Strong bearish sentiment';
            else if (score < -0.1) explanation = 'Negative - Mild bearish sentiment';
            else explanation = 'Neutral - Mixed or balanced sentiment';
            
            element.setAttribute('title', explanation);
            element.style.cursor = 'help';
        }
    });
}

function addQuickActions() {
    const quickActionsHTML = `
        <div class="quick-actions">
            <button class="quick-btn" onclick="analyzePopular()">
                <i class="fas fa-fire"></i> Popular Stocks
            </button>
            <button class="quick-btn" onclick="analyzeWatchlist()">
                <i class="fas fa-star"></i> My Watchlist
            </button>
            <button class="quick-btn" onclick="compareMode()">
                <i class="fas fa-balance-scale"></i> Compare
            </button>
        </div>
    `;
    
    document.querySelector('.search-section').insertAdjacentHTML('beforeend', quickActionsHTML);
}

function analyzePopular() {
    document.getElementById('companyInput').value = 'Apple, Tesla, Microsoft';
    document.getElementById('analyzeBtn').click();
}

// Allow Enter key to trigger analysis
document.getElementById('companyInput').addEventListener('keypress', function(e) {
    if (e.key === 'Enter') {
        document.getElementById('analyzeBtn').click();
    }
});

// Add sample company suggestions with cycling animation
const sampleCompanies = ['Apple', 'Microsoft', 'Tesla', 'Amazon', 'Google', 'Meta', 'NVIDIA', 'Netflix'];
const companyInput = document.getElementById('companyInput');

let placeholderIndex = 0;
setInterval(() => {
    const suggestions = sampleCompanies.slice(placeholderIndex, placeholderIndex + 3);
    companyInput.placeholder = `Try: ${suggestions.join(', ')}...`;
    placeholderIndex = (placeholderIndex + 1) % sampleCompanies.length;
}, 3000);

// Add input validation and visual feedback
companyInput.addEventListener('input', function() {
    const value = this.value;
    const companies = value.split(',').map(c => c.trim()).filter(c => c);
    
    if (companies.length > 0) {
        this.style.borderColor = 'rgba(0, 212, 170, 0.5)';
    } else {
        this.style.borderColor = 'rgba(255, 255, 255, 0.2)';
    }
});
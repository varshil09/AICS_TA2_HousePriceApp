// Global variables
const STATIC_DEV_PORTS = ['8000', '5500', '3000', '5173'];
const API_BASE = window.location.protocol === 'file:'
    ? 'http://127.0.0.1:5000'
    : (STATIC_DEV_PORTS.includes(window.location.port)
        ? `${window.location.protocol}//${window.location.hostname || '127.0.0.1'}:5000`
        : window.location.origin);

if (typeof Chart !== 'undefined') {
    Chart.defaults.color = '#d4d4d4';
    Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.1)';
    Chart.defaults.font.family = "'IBM Plex Mono', monospace";
}

let charts = {};
let plotlyChart = null;
let distributionChart = null;
let currentDistributionView = 'histogram';
let currentFeedbackId = null;

// ==================== TAB SWITCHING ====================
function switchTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
        if ((btn.getAttribute('onclick') || '').includes(`'${tabName}'`)) {
            btn.classList.add('active');
        }
    });
    document.getElementById(`${tabName}-tab`).classList.add('active');

    if (tabName === 'home') {
        setTimeout(() => {
            loadHomeStats();
        }, 100);
    }

    if (tabName === 'predictor' || tabName === 'security') {
        setTimeout(() => {
            refreshSecurityStatus();
        }, 100);
    }

    if (tabName === 'analytics') {
        setTimeout(() => {
            loadStatistics();
            updateChart();
            loadNeighborhoodChart();
            loadYearTrendChart();
            loadQualityChart();
            loadFeatureImportance();
        }, 100);
    }

    if (tabName === 'correlation') {
        setTimeout(() => {
            updateHeatmap();
            loadPriceDistribution();
            updateBoxplot();
            loadCorrelationTable();
        }, 100);
    }

    if (tabName === 'history') {
        setTimeout(() => {
            loadHistory();
            loadHistoryStats();
        }, 100);
    }
    
    if (tabName === 'about') {
        // No specific loading needed for about page
    }
}

// ==================== HOME PAGE FUNCTIONS ====================
async function loadHomeStats() {
    try {
        const response = await fetch(`${API_BASE}/api/statistics`);
        const data = await response.json();
        
        const avgPriceElement = document.getElementById('home-avg-price');
        const totalHousesElement = document.getElementById('home-total-houses');
        
        if (avgPriceElement) {
            avgPriceElement.textContent = `$${data.mean_price.toLocaleString()}`;
        }
        
        if (totalHousesElement) {
            totalHousesElement.textContent = data.total_houses.toLocaleString();
        }
    } catch (error) {
        console.error('Error loading home stats:', error);
        const avgPriceElement = document.getElementById('home-avg-price');
        const totalHousesElement = document.getElementById('home-total-houses');
        
        if (avgPriceElement) avgPriceElement.textContent = '$180,796';
        if (totalHousesElement) totalHousesElement.textContent = '1,460';
    }
}

function quickPredict(type) {
    // Switch to predictor tab
    switchTab('predictor');
    
    // Set values based on selection
    setTimeout(() => {
        if (type === 'average') {
            document.getElementById('GrLivArea').value = 1500;
            document.getElementById('OverallQual').value = 6;
            document.getElementById('YearBuilt').value = 2000;
            document.getElementById('GarageCars').value = 2;
            document.getElementById('TotalBsmtSF').value = 800;
            document.getElementById('Fireplaces').value = 1;
            document.getElementById('Neighborhood').value = 'CollgCr';
        } else if (type === 'luxury') {
            document.getElementById('GrLivArea').value = 3200;
            document.getElementById('OverallQual').value = 9;
            document.getElementById('YearBuilt').value = 2015;
            document.getElementById('GarageCars').value = 3;
            document.getElementById('TotalBsmtSF').value = 1800;
            document.getElementById('Fireplaces').value = 2;
            document.getElementById('Neighborhood').value = 'StoneBr';
        } else if (type === 'budget') {
            document.getElementById('GrLivArea').value = 900;
            document.getElementById('OverallQual').value = 4;
            document.getElementById('YearBuilt').value = 1970;
            document.getElementById('GarageCars').value = 1;
            document.getElementById('TotalBsmtSF').value = 300;
            document.getElementById('Fireplaces').value = 0;
            document.getElementById('Neighborhood').value = 'OldTown';
        }
        
        // Trigger prediction
        const form = document.getElementById('predictionForm');
        const submitEvent = new Event('submit', { bubbles: true });
        form.dispatchEvent(submitEvent);
        
        // Show toast notification
        showToast(`📊 ${type.charAt(0).toUpperCase() + type.slice(1)} home values loaded! Click Predict to see estimate.`);
    }, 100);
}

// ==================== CHART FUNCTIONS ====================
function changeChartType() {
    const chartType = document.getElementById('chartType').value;
    const controls2D = document.getElementById('controls2D');
    const controls3D = document.getElementById('controls3D');
    const chartTitle = document.getElementById('chartTitle');

    if (chartType === '2d') {
        if (controls2D) controls2D.style.display = 'flex';
        if (controls3D) controls3D.style.display = 'none';
        if (chartTitle) chartTitle.innerHTML = '📊 2D Scatter Plot';
    } else {
        if (controls2D) controls2D.style.display = 'none';
        if (controls3D) controls3D.style.display = 'flex';
        if (chartTitle) chartTitle.innerHTML = '🎯 3D Scatter Plot';
    }
    updateChart();
}

async function updateChart() {
    const chartType = document.getElementById('chartType').value;

    if (chartType === '2d') {
        await render2DScatter();
    } else {
        await render3DScatter();
    }
}

async function render2DScatter() {
    const xFeature = document.getElementById('axisX_2d').value;
    const colorFeature = document.getElementById('colorBy_2d').value;

    try {
        const response = await fetch(`${API_BASE}/api/scatter-data?x=${xFeature}&color=${colorFeature}`);
        const data = await response.json();

        const trace = {
            x: data.x,
            y: data.prices,
            mode: 'markers',
            type: 'scatter',
            marker: {
                size: 8,
                color: data.color_values,
                colorscale: 'Viridis',
                showscale: true,
                colorbar: {
                    title: colorFeature.replace(/([A-Z])/g, ' $1').trim(),
                    thickness: 20
                },
                opacity: 0.7
            },
            text: data.hover_text,
            hoverinfo: 'text'
        };

        const layout = {
            title: {
                text: `${xFeature.replace(/([A-Z])/g, ' $1').trim()} vs Sale Price`,
                font: { size: 16, color: '#f5f5f5', family: 'Space Grotesk, sans-serif' }
            },
            font: { color: '#bdbdbd', family: 'IBM Plex Mono, monospace' },
            xaxis: {
                title: xFeature.replace(/([A-Z])/g, ' $1').trim(),
                gridcolor: 'rgba(255, 255, 255, 0.08)'
            },
            yaxis: {
                title: 'Sale Price ($)',
                tickformat: '$,.0f',
                gridcolor: 'rgba(255, 255, 255, 0.08)'
            },
            height: 600,
            margin: { l: 70, r: 70, t: 60, b: 50 },
            plot_bgcolor: 'rgba(12, 12, 12, 0.72)',
            paper_bgcolor: 'rgba(0, 0, 0, 0)',
            hovermode: 'closest'
        };

        Plotly.newPlot('plotlyChart', [trace], layout);
    } catch (error) {
        console.error('Error rendering 2D scatter:', error);
        showChartError();
    }
}

async function render3DScatter() {
    const xFeature = document.getElementById('axisX_3d').value;
    const yFeature = document.getElementById('axisY_3d').value;

    try {
        const response = await fetch(`${API_BASE}/api/3d-scatter-data?x=${xFeature}&y=${yFeature}`);
        const data = await response.json();

        const trace = {
            x: data.x,
            y: data.y,
            z: data.prices,
            mode: 'markers',
            type: 'scatter3d',
            marker: {
                size: 4,
                color: data.prices,
                colorscale: 'Viridis',
                showscale: true,
                colorbar: {
                    title: 'Sale Price ($)',
                    tickformat: '$,.0f'
                },
                opacity: 0.8
            },
            text: data.hover_text,
            hoverinfo: 'text'
        };

        const layout = {
            title: {
                text: `3D: ${xFeature.replace(/([A-Z])/g, ' $1').trim()} vs ${yFeature.replace(/([A-Z])/g, ' $1').trim()} vs Price`,
                font: { size: 16, color: '#f5f5f5', family: 'Space Grotesk, sans-serif' }
            },
            font: { color: '#bdbdbd', family: 'IBM Plex Mono, monospace' },
            scene: {
                xaxis: { title: xFeature.replace(/([A-Z])/g, ' $1').trim(), gridcolor: 'rgba(255, 255, 255, 0.1)' },
                yaxis: { title: yFeature.replace(/([A-Z])/g, ' $1').trim(), gridcolor: 'rgba(255, 255, 255, 0.1)' },
                zaxis: { title: 'Sale Price ($)', tickformat: '$,.0f', gridcolor: 'rgba(255, 255, 255, 0.1)' },
                camera: { eye: { x: 1.5, y: 1.5, z: 1.5 } }
            },
            height: 600,
            margin: { l: 0, r: 0, b: 0, t: 60 },
            paper_bgcolor: 'rgba(0, 0, 0, 0)'
        };

        Plotly.newPlot('plotlyChart', [trace], layout);
    } catch (error) {
        console.error('Error rendering 3D scatter:', error);
        showChartError();
    }
}

function showChartError() {
    const container = document.getElementById('plotlyChart');
    if (container) {
        container.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: center; height: 100%; background: #f8f9fa; border-radius: 12px;">
                <div style="text-align: center;">
                    <p style="color: #c0392b; font-size: 18px;">⚠️ Could not load chart data</p>
                    <p style="color: #666;">Make sure Flask backend is running on port 5000</p>
                </div>
            </div>
        `;
    }
}

// ==================== STATISTICS & CHARTS ====================
async function loadStatistics() {
    try {
        const response = await fetch(`${API_BASE}/api/statistics`);
        const data = await response.json();

        const avgPrice = document.getElementById('avg-price');
        const medianPrice = document.getElementById('median-price');
        const priceRange = document.getElementById('price-range');
        const totalHouses = document.getElementById('total-houses');

        if (avgPrice) avgPrice.textContent = `$${data.mean_price.toLocaleString()}`;
        if (medianPrice) medianPrice.textContent = `$${data.median_price.toLocaleString()}`;
        if (priceRange) priceRange.textContent = `$${data.min_price.toLocaleString()} - $${data.max_price.toLocaleString()}`;
        if (totalHouses) totalHouses.textContent = data.total_houses.toLocaleString();
    } catch (error) {
        console.error('Error loading statistics:', error);
    }
}

async function loadNeighborhoodChart() {
    try {
        const response = await fetch(`${API_BASE}/api/price-by-neighborhood`);
        const data = await response.json();

        const ctx = document.getElementById('neighborhoodChart')?.getContext('2d');
        if (!ctx) return;

        const topNeighborhoods = data.neighborhoods.slice(0, 10);
        const topPrices = data.means.slice(0, 10);

        if (charts.neighborhoodChart) charts.neighborhoodChart.destroy();

        charts.neighborhoodChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: topNeighborhoods,
                datasets: [{
                    label: 'Average Price',
                    data: topPrices,
                    backgroundColor: 'rgba(153, 102, 255, 0.7)',
                    borderColor: 'rgba(153, 102, 255, 1)',
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    tooltip: { callbacks: { label: (ctx) => `$${ctx.raw.toLocaleString()}` } }
                },
                scales: {
                    y: {
                        title: { display: true, text: 'Price ($)' },
                        ticks: { callback: (val) => `$${val.toLocaleString()}` }
                    }
                }
            }
        });
    } catch (error) {
        console.error('Error loading neighborhood chart:', error);
    }
}

async function loadYearTrendChart() {
    try {
        const response = await fetch(`${API_BASE}/api/price-over-time`);
        const data = await response.json();

        const ctx = document.getElementById('yearTrendChart')?.getContext('2d');
        if (!ctx) return;

        if (charts.yearTrendChart) charts.yearTrendChart.destroy();

        charts.yearTrendChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: data.years,
                datasets: [
                    {
                        label: 'Average Price',
                        data: data.means,
                        borderColor: 'rgba(75, 192, 192, 1)',
                        backgroundColor: 'rgba(75, 192, 192, 0.2)',
                        fill: true,
                        tension: 0.4
                    },
                    {
                        label: 'Median Price',
                        data: data.medians,
                        borderColor: 'rgba(255, 99, 132, 1)',
                        backgroundColor: 'rgba(255, 99, 132, 0.1)',
                        fill: true,
                        tension: 0.4
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    tooltip: { callbacks: { label: (ctx) => `$${ctx.raw.toLocaleString()}` } }
                },
                scales: {
                    y: {
                        title: { display: true, text: 'Price ($)' },
                        ticks: { callback: (val) => `$${val.toLocaleString()}` }
                    },
                    x: { title: { display: true, text: 'Year Built' } }
                }
            }
        });
    } catch (error) {
        console.error('Error loading year trend chart:', error);
    }
}

async function loadQualityChart() {
    try {
        const response = await fetch(`${API_BASE}/api/price-by-quality`);
        const data = await response.json();

        const ctx = document.getElementById('qualityChart')?.getContext('2d');
        if (!ctx) return;

        if (charts.qualityChart) charts.qualityChart.destroy();

        charts.qualityChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: data.qualities,
                datasets: [
                    {
                        label: 'Average Price',
                        data: data.means,
                        backgroundColor: 'rgba(255, 99, 132, 0.7)',
                        borderColor: 'rgba(255, 99, 132, 1)',
                        borderWidth: 1,
                        yAxisID: 'y'
                    },
                    {
                        label: 'Number of Houses',
                        data: data.counts,
                        type: 'line',
                        borderColor: 'rgba(54, 162, 235, 1)',
                        backgroundColor: 'rgba(54, 162, 235, 0.1)',
                        fill: false,
                        tension: 0.4,
                        yAxisID: 'y1'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    tooltip: {
                        callbacks: {
                            label: (context) => {
                                if (context.dataset.label === 'Average Price') {
                                    return `$${context.raw.toLocaleString()}`;
                                }
                                return `${context.raw} houses`;
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        title: { display: true, text: 'Price ($)' },
                        ticks: { callback: (val) => `$${val.toLocaleString()}` }
                    },
                    y1: {
                        position: 'right',
                        title: { display: true, text: 'Count' },
                        grid: { drawOnChartArea: false }
                    }
                }
            }
        });
    } catch (error) {
        console.error('Error loading quality chart:', error);
    }
}

async function loadFeatureImportance() {
    try {
        const response = await fetch(`${API_BASE}/api/feature-importance`);
        const data = await response.json();

        const ctx = document.getElementById('featureImportanceChart')?.getContext('2d');
        if (!ctx) return;

        if (charts.featureImportanceChart) charts.featureImportanceChart.destroy();

        charts.featureImportanceChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: data.features.slice(0, 15),
                datasets: [{
                    label: 'Importance Score',
                    data: data.importance.slice(0, 15),
                    backgroundColor: 'rgba(255, 159, 64, 0.7)',
                    borderColor: 'rgba(255, 159, 64, 1)',
                    borderWidth: 1
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    tooltip: { callbacks: { label: (ctx) => ctx.raw.toFixed(4) } }
                },
                scales: {
                    x: { title: { display: true, text: 'Importance' } }
                }
            }
        });
    } catch (error) {
        console.error('Error loading feature importance:', error);
    }
}

// ==================== CORRELATION FUNCTIONS ====================
async function updateHeatmap() {
    try {
        const response = await fetch(`${API_BASE}/api/correlation-matrix`);
        const data = await response.json();

        const featureCount = document.getElementById('featureCount')?.value || '10';
        const colorScheme = document.getElementById('colorScheme')?.value || 'RdBu';

        let features = [...data.features];
        let matrix = data.matrix.map(row => [...row]);

        if (featureCount !== 'all') {
            const count = parseInt(featureCount);
            const salePriceIndex = features.indexOf('SalePrice');
            const correlations = matrix.map(row => Math.abs(row[salePriceIndex]));
            const indices = correlations.map((_, i) => i).sort((a, b) => correlations[b] - correlations[a]);
            const topIndices = indices.slice(0, count);
            features = topIndices.map(i => features[i]);
            matrix = topIndices.map(i => topIndices.map(j => data.matrix[i][j]));
        }

        const heatmapTrace = {
            z: matrix,
            x: features,
            y: features,
            type: 'heatmap',
            colorscale: colorScheme,
            showscale: true,
            zmin: -1,
            zmax: 1,
            text: matrix.map(row => row.map(val => val.toFixed(2))),
            texttemplate: '%{text}',
            textfont: { size: 10 }
        };

        const layout = {
            title: { text: 'Feature Correlation Matrix', font: { color: '#f5f5f5', family: 'Space Grotesk, sans-serif' } },
            font: { color: '#bdbdbd', family: 'IBM Plex Mono, monospace' },
            xaxis: { title: 'Features', tickangle: -45, tickfont: { size: 10 } },
            yaxis: { title: 'Features', tickfont: { size: 10 } },
            height: 800,
            margin: { l: 120, r: 20, t: 60, b: 120 },
            paper_bgcolor: 'rgba(0, 0, 0, 0)',
            plot_bgcolor: 'rgba(12, 12, 12, 0.72)'
        };

        Plotly.newPlot('correlationHeatmap', [heatmapTrace], layout);
    } catch (error) {
        console.error('Error updating heatmap:', error);
    }
}

async function loadCorrelationTable() {
    try {
        const response = await fetch(`${API_BASE}/api/feature-correlation`);
        const data = await response.json();

        let html = '<table class="data-table"><thead>32<th>Feature</th>';
        data.features.forEach(f => {
            html += `<th>${f}</th>`;
        });
        html += '</thead><tbody>';

        for (let i = 0; i < data.features.length; i++) {
            html += `<tr><td><strong>${data.features[i]}</strong></td>`;
            for (let j = 0; j < data.matrix[i].length; j++) {
                const value = data.matrix[i][j];
                let colorClass = '';
                if (Math.abs(value) > 0.7) colorClass = 'corr-high';
                else if (Math.abs(value) > 0.4) colorClass = 'corr-medium';
                else if (Math.abs(value) > 0.2) colorClass = 'corr-low';
                html += `<td class="${colorClass}">${value.toFixed(2)}</td>`;
            }
            html += '</tr>';
        }
        html += '</tbody></table>';

        const tableContainer = document.getElementById('correlationTable');
        if (tableContainer) tableContainer.innerHTML = html;
    } catch (error) {
        console.error('Error loading correlation table:', error);
    }
}

function changeDistributionView(view) {
    currentDistributionView = view;
    
    const btns = document.querySelectorAll('.dist-btn');
    btns.forEach(btn => btn.classList.remove('active'));
    if (event && event.target) event.target.classList.add('active');

    loadPriceDistribution();
}

async function loadPriceDistribution() {
    try {
        const response = await fetch(`${API_BASE}/api/price-distribution`);
        const data = await response.json();
        
        const container = document.getElementById('priceDistributionContainer');
        if (!container) return;
        
        const prices = data.prices;
        
        const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
        const median = [...prices].sort((a, b) => a - b)[Math.floor(prices.length / 2)];
        const stdDev = Math.sqrt(prices.reduce((sq, n) => sq + Math.pow(n - mean, 2), 0) / prices.length);
        
        const minPrice = Math.min(...prices);
        const maxPrice = Math.max(...prices);
        const binCount = 30;
        const binWidth = (maxPrice - minPrice) / binCount;
        
        const bins = Array(binCount).fill(0);
        const binEdges = [];
        
        for (let i = 0; i <= binCount; i++) {
            binEdges.push(minPrice + i * binWidth);
        }
        
        prices.forEach(price => {
            const binIndex = Math.min(Math.floor((price - minPrice) / binWidth), binCount - 1);
            bins[binIndex]++;
        });
        
        const binCenters = [];
        for (let i = 0; i < binCount; i++) {
            binCenters.push(minPrice + (i + 0.5) * binWidth);
        }
        
        let trace;
        
        if (currentDistributionView === 'histogram') {
            trace = {
                x: binCenters,
                y: bins,
                type: 'bar',
                name: 'Frequency',
                marker: { color: 'rgba(54, 162, 235, 0.7)' },
                hovertemplate: 'Price: $%{x:,.0f}<br>Houses: %{y}<extra></extra>'
            };
        } else if (currentDistributionView === 'density') {
            const total = prices.length;
            const density = bins.map(count => (count / total) / binWidth * 1000000);
            trace = {
                x: binCenters,
                y: density,
                type: 'scatter',
                mode: 'lines+fill',
                name: 'Density',
                fill: 'tozeroy',
                line: { color: 'rgba(75, 192, 192, 1)', width: 2 },
                fillcolor: 'rgba(75, 192, 192, 0.3)',
                hovertemplate: 'Price: $%{x:,.0f}<br>Density: %{y:.2f}<extra></extra>'
            };
        } else {
            const total = prices.length;
            const cumulative = [];
            for (let i = 0; i <= binCount; i++) {
                const threshold = minPrice + i * binWidth;
                const countBelow = prices.filter(p => p <= threshold).length;
                cumulative.push((countBelow / total) * 100);
            }
            trace = {
                x: binEdges,
                y: cumulative,
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Cumulative %',
                line: { color: 'rgba(153, 102, 255, 1)', width: 2 },
                marker: { size: 4, color: 'rgba(153, 102, 255, 1)' },
                fill: 'tozeroy',
                fillcolor: 'rgba(153, 102, 255, 0.2)',
                hovertemplate: 'Price: $%{x:,.0f}<br>Cumulative: %{y:.1f}%<extra></extra>'
            };
        }
        
        const layout = {
            title: {
                text: currentDistributionView === 'histogram' ? 'House Price Distribution' :
                       currentDistributionView === 'density' ? 'Price Density Distribution' :
                       'Cumulative Price Distribution',
                font: { size: 14, color: '#f5f5f5', family: 'Space Grotesk, sans-serif' }
            },
            font: { color: '#bdbdbd', family: 'IBM Plex Mono, monospace' },
            xaxis: { title: 'Sale Price ($)', tickformat: '$,.0f', gridcolor: 'rgba(255, 255, 255, 0.08)' },
            yaxis: {
                title: currentDistributionView === 'histogram' ? 'Number of Houses' :
                       currentDistributionView === 'density' ? 'Density (per million $)' :
                       'Cumulative Percentage (%)',
                gridcolor: 'rgba(255, 255, 255, 0.08)'
            },
            height: 450,
            margin: { l: 70, r: 50, t: 60, b: 50 },
            plot_bgcolor: 'rgba(12, 12, 12, 0.72)',
            paper_bgcolor: 'rgba(0, 0, 0, 0)',
            bargap: 0.05,
            showlegend: false
        };
        
        if (currentDistributionView === 'histogram' || currentDistributionView === 'density') {
            layout.shapes = [
                { type: 'line', x0: mean, x1: mean, y0: 0, y1: 1, yref: 'paper', line: { color: 'red', width: 2, dash: 'dash' } },
                { type: 'line', x0: median, x1: median, y0: 0, y1: 1, yref: 'paper', line: { color: 'green', width: 2, dash: 'dash' } }
            ];
        }
        
        Plotly.newPlot('priceDistributionContainer', [trace], layout);
        
        const skewness = ((mean - median) / stdDev).toFixed(2);
        const statsHtml = `
            <div class="stats-row">
                <div class="stat-box"><span class="stat-label">Mean Price</span><span class="stat-value">$${mean.toLocaleString()}</span></div>
                <div class="stat-box"><span class="stat-label">Median Price</span><span class="stat-value">$${median.toLocaleString()}</span></div>
                <div class="stat-box"><span class="stat-label">Std Deviation</span><span class="stat-value">$${stdDev.toLocaleString()}</span></div>
                <div class="stat-box"><span class="stat-label">Range</span><span class="stat-value">$${minPrice.toLocaleString()} - $${maxPrice.toLocaleString()}</span></div>
                <div class="stat-box"><span class="stat-label">Skewness</span><span class="stat-value">${skewness}</span></div>
                <div class="stat-box"><span class="stat-label">Total Houses</span><span class="stat-value">${prices.length.toLocaleString()}</span></div>
            </div>
        `;
        
        const statsContainer = document.getElementById('price-distribution-stats');
        if (statsContainer) statsContainer.innerHTML = statsHtml;
    } catch (error) {
        console.error('Error loading price distribution:', error);
    }
}

async function updateBoxplot() {
    try {
        const sortBy = document.getElementById('boxplotSortBy')?.value || 'price';
        const topN = parseInt(document.getElementById('boxplotTopN')?.value || '10');
        
        const response = await fetch(`${API_BASE}/api/boxplot-data?feature=Neighborhood`);
        const data = await response.json();
        
        const boxplotContainer = document.getElementById('boxplotChart');
        if (!boxplotContainer) return;
        
        let neighborhoods = [];
        for (let i = 0; i < data.categories.length; i++) {
            const prices = [...data.data[i]].sort((a, b) => a - b);
            const median = prices[Math.floor(prices.length / 2)];
            neighborhoods.push({
                name: data.categories[i],
                prices: data.data[i],
                median: median,
                count: prices.length
            });
        }
        
        if (sortBy === 'price') neighborhoods.sort((a, b) => b.median - a.median);
        else if (sortBy === 'name') neighborhoods.sort((a, b) => a.name.localeCompare(b.name));
        else if (sortBy === 'count') neighborhoods.sort((a, b) => b.count - a.count);
        
        const topNeighborhoods = neighborhoods.slice(0, topN);
        
        const traces = [];
        const colors = ['rgba(54, 162, 235, 0.7)', 'rgba(255, 99, 132, 0.7)', 'rgba(75, 192, 192, 0.7)', 'rgba(153, 102, 255, 0.7)'];
        
        topNeighborhoods.forEach((hood, idx) => {
            traces.push({
                y: hood.prices,
                type: 'box',
                name: hood.name,
                boxmean: 'sd',
                marker: { color: colors[idx % colors.length] },
                boxpoints: 'outliers',
                hovertemplate: '%{y:$,.0f}<extra></extra>'
            });
        });
        
        const layout = {
            title: { text: 'Price Distribution by Neighborhood', font: { color: '#f5f5f5', family: 'Space Grotesk, sans-serif' } },
            font: { color: '#bdbdbd', family: 'IBM Plex Mono, monospace' },
            xaxis: { title: 'Neighborhood', tickangle: -45, tickfont: { size: 11 }, gridcolor: 'rgba(255, 255, 255, 0.08)' },
            yaxis: { title: 'Sale Price ($)', tickformat: '$,.0f', gridcolor: 'rgba(255, 255, 255, 0.08)' },
            height: 500,
            margin: { l: 80, r: 40, t: 60, b: 100 },
            plot_bgcolor: 'rgba(12, 12, 12, 0.72)',
            paper_bgcolor: 'rgba(0, 0, 0, 0)',
            showlegend: false
        };
        
        Plotly.newPlot('boxplotChart', traces, layout);
        
        const bestNeighborhood = topNeighborhoods[0];
        const worstNeighborhood = topNeighborhoods[topNeighborhoods.length - 1];
        const priceGap = bestNeighborhood && worstNeighborhood ? 
            ((bestNeighborhood.median - worstNeighborhood.median) / worstNeighborhood.median * 100).toFixed(0) : 0;
        
        const insightsHtml = `
            <div class="boxplot-insights-content">
                <h4>📊 Key Insights</h4>
                <div class="insights-grid-small">
                    <div class="insight-badge">🏆 <strong>Highest Price:</strong> ${bestNeighborhood?.name || 'N/A'} - $${bestNeighborhood?.median?.toLocaleString() || 0}</div>
                    <div class="insight-badge">📉 <strong>Lowest Price:</strong> ${worstNeighborhood?.name || 'N/A'} - $${worstNeighborhood?.median?.toLocaleString() || 0}</div>
                    <div class="insight-badge">📈 <strong>Price Gap:</strong> ${priceGap}% difference</div>
                </div>
                <div class="insight-note">💡 <strong>Investment Tip:</strong> ${bestNeighborhood?.name || 'Top neighborhoods'} shows the highest median price.</div>
            </div>
        `;
        
        const insightsContainer = document.getElementById('boxplot-insights');
        if (insightsContainer) insightsContainer.innerHTML = insightsHtml;
    } catch (error) {
        console.error('Error updating boxplot:', error);
    }
}

// ==================== HISTORY FUNCTIONS ====================
async function loadHistory() {
    try {
        const response = await fetch(`${API_BASE}/api/history`);
        const data = await response.json();

        if (data.success) {
            displayHistory(data.history);
        }
    } catch (error) {
        console.error('Error loading history:', error);
        const tbody = document.getElementById('history-table-body');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" class="error-text">Failed to load history</td></tr>';
        }
    }
}

function displayHistory(history) {
    const tbody = document.getElementById('history-table-body');
    if (!tbody) return;

    if (history.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-text">No predictions yet. Make a prediction to see it here!</td></tr>';
        return;
    }

    tbody.innerHTML = history.map(item => {
        let confidenceDisplay = 'N/A';
        if (item.formatted_lower && item.formatted_upper) {
            confidenceDisplay = `${item.formatted_lower} - ${item.formatted_upper}`;
        }
        
        const feedbackButton = item.is_verified ? 
            '<span class="verified-badge">✓ Verified</span>' : 
            `<button class="btn-feedback" onclick="showFeedbackModal(${item.id})">📝 Add Actual Price</button>`;
        
        return `
            <tr>
                <td>${new Date(item.timestamp).toLocaleString()}</td>
                <td class="price-cell">${item.formatted_price || `$${item.predicted_price?.toLocaleString()}`}</td>
                <td>${confidenceDisplay}</td>
                <td>
                    <div class="feature-badges">
                        <span class="badge">🏠 ${item.input_features?.GrLivArea || 0} sqft</span>
                        <span class="badge">⭐ Q${item.input_features?.OverallQual || 0}</span>
                        <span class="badge">📅 ${item.input_features?.YearBuilt || 0}</span>
                        <span class="badge">📍 ${item.input_features?.Neighborhood || 'Unknown'}</span>
                    </div>
                </td>
                <td class="${item.vs_average_percent?.includes('-') ? 'negative' : 'positive'}">
                    ${item.vs_average_diff || 'N/A'} (${item.vs_average_percent || 'N/A'})
                </td>
                <td class="feedback-cell">${feedbackButton}</td>
                <td><button class="btn-delete" onclick="deletePrediction(${item.id})">🗑️</button></td>
            </tr>
        `;
    }).join('');
}

async function loadHistoryStats() {
    try {
        const response = await fetch(`${API_BASE}/api/history/stats`);
        const data = await response.json();

        if (data.success) {
            const totalElem = document.getElementById('total-predictions');
            const avgElem = document.getElementById('avg-prediction');
            const maxElem = document.getElementById('max-prediction');
            const minElem = document.getElementById('min-prediction');
            
            if (totalElem) totalElem.textContent = data.total_predictions;
            if (avgElem) avgElem.textContent = `$${data.avg_prediction.toLocaleString()}`;
            if (maxElem) maxElem.textContent = `$${data.max_prediction.toLocaleString()}`;
            if (minElem) minElem.textContent = `$${data.min_prediction.toLocaleString()}`;
        }
    } catch (error) {
        console.error('Error loading history stats:', error);
    }
}

function getAdminBearerToken() {
    return sessionStorage.getItem('ames_admin_bearer') || '';
}

function updateAdminAuthUI(isUnlocked) {
    const pill = document.getElementById('adminAuthPill');
    const text = document.getElementById('adminAuthText');
    const input = document.getElementById('adminTokenInput');
    const unlockBtn = document.getElementById('adminUnlockBtn');
    const lockBtn = document.getElementById('adminLockBtn');

    if (pill) {
        pill.textContent = isUnlocked ? 'ADMIN UNLOCKED' : 'LOCKED';
        pill.className = `status-pill ${isUnlocked ? 'verified' : 'checking'}`;
    }
    if (text) {
        text.textContent = isUnlocked
            ? 'Signed HMAC-SHA256 Bearer session active for destructive actions.'
            : 'Read-only mode: Admin Token required to delete or clear history.';
    }
    if (input) input.style.display = isUnlocked ? 'none' : 'inline-block';
    if (unlockBtn) unlockBtn.style.display = isUnlocked ? 'none' : 'inline-block';
    if (lockBtn) lockBtn.style.display = isUnlocked ? 'inline-block' : 'none';
}

async function checkAdminSession() {
    const token = getAdminBearerToken();
    if (!token) {
        updateAdminAuthUI(false);
        return;
    }
    try {
        const resp = await fetch(`${API_BASE}/api/auth/status`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const data = await resp.json();
        if (!data.authenticated) {
            sessionStorage.removeItem('ames_admin_bearer');
            updateAdminAuthUI(false);
        } else {
            updateAdminAuthUI(true);
        }
    } catch {
        updateAdminAuthUI(false);
    }
}

async function unlockAdminMode() {
    const input = document.getElementById('adminTokenInput');
    const rawToken = input ? input.value.trim() : '';
    if (!rawToken) {
        showToast('Enter the Admin Token from backend/.admin_token first.');
        return;
    }
    try {
        const resp = await fetch(`${API_BASE}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: rawToken })
        });
        const data = await resp.json();
        if (resp.ok && data.success && data.token) {
            sessionStorage.setItem('ames_admin_bearer', data.token);
            if (input) input.value = '';
            updateAdminAuthUI(true);
            showToast('Admin mode unlocked (HMAC Bearer token issued).');
            refreshSecurityStatus();
        } else {
            showToast(data.error || 'Invalid Admin Token.');
            refreshSecurityStatus();
        }
    } catch {
        showToast('Cannot reach server to authenticate.');
    }
}

function lockAdminMode() {
    sessionStorage.removeItem('ames_admin_bearer');
    updateAdminAuthUI(false);
    showToast('Admin mode locked (read-only).');
}

async function deletePrediction(id) {
    const token = getAdminBearerToken();
    if (!token) {
        showToast('Locked: Unlock Admin Token above to delete history.');
        return;
    }
    if (confirm('Are you sure you want to delete this prediction?')) {
        try {
            const response = await fetch(`${API_BASE}/api/history/delete/${id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await response.json();
            if (response.ok && data.success) {
                loadHistory();
                loadHistoryStats();
                showToast('Prediction deleted successfully!');
            } else {
                if (response.status === 401) lockAdminMode();
                showToast(data.error || 'Delete rejected.');
            }
        } catch (error) {
            console.error('Error deleting prediction:', error);
        }
    }
}

async function clearHistory() {
    const token = getAdminBearerToken();
    if (!token) {
        showToast('Locked: Unlock Admin Token above to clear history.');
        return;
    }
    if (confirm('⚠️ Are you sure you want to clear ALL prediction history?')) {
        try {
            const response = await fetch(`${API_BASE}/api/history/clear`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await response.json();
            if (response.ok && data.success) {
                loadHistory();
                loadHistoryStats();
                showToast('All history cleared successfully!');
            } else {
                if (response.status === 401) lockAdminMode();
                showToast(data.error || 'Clear rejected.');
            }
        } catch (error) {
            console.error('Error clearing history:', error);
        }
    }
}

// ==================== FEEDBACK FUNCTIONS ====================
function showFeedbackModal(predictionId) {
    currentFeedbackId = predictionId;
    const modal = document.getElementById('feedbackModal');
    if (modal) modal.style.display = 'flex';
}

function closeFeedbackModal() {
    const modal = document.getElementById('feedbackModal');
    if (modal) modal.style.display = 'none';
    currentFeedbackId = null;
    const priceInput = document.getElementById('actualPrice');
    if (priceInput) priceInput.value = '';
}

function submitFeedback() {
    const actualPrice = document.getElementById('actualPrice')?.value;
    const rating = document.querySelector('.star.active')?.getAttribute('data-rating') || 3;

    if (!actualPrice) {
        alert('Please enter the actual sale price');
        return;
    }

    fetch(`${API_BASE}/api/feedback/${currentFeedbackId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            actual_price: parseFloat(actualPrice),
            user_rating: parseInt(rating)
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            showToast('Thank you for your feedback!');
            closeFeedbackModal();
            loadHistory();
            loadHistoryStats();
        } else {
            alert('Error: ' + data.error);
        }
    })
    .catch(error => {
        console.error('Error:', error);
        alert('Failed to submit feedback');
    });
}

function showToast(message) {
    let toast = document.querySelector('.toast-notification');
    if (!toast) {
        toast = document.createElement('div');
        toast.className = 'toast-notification';
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

// ==================== AI SECURITY SHIELD FUNCTIONS ====================
function getCurrentPredictorPayload() {
    const grLivArea = parseInt(document.getElementById('GrLivArea')?.value || 1500, 10);
    const firstFlr = parseInt(document.getElementById('1stFlrSF')?.value || 1000, 10);
    const lotArea = parseInt(document.getElementById('LotArea')?.value || 10000, 10);
    const bedrooms = parseInt(document.getElementById('BedroomAbvGr')?.value || 3, 10);
    const fullBath = parseInt(document.getElementById('FullBath')?.value || 2, 10);

    return {
        GrLivArea: grLivArea,
        LotArea: lotArea,
        TotalBsmtSF: parseInt(document.getElementById('TotalBsmtSF')?.value || 800, 10),
        '1stFlrSF': firstFlr,
        '2ndFlrSF': Math.max(0, grLivArea - firstFlr),
        OverallQual: parseInt(document.getElementById('OverallQual')?.value || 7, 10),
        OverallCond: parseInt(document.getElementById('OverallCond')?.value || 5, 10),
        YearBuilt: parseInt(document.getElementById('YearBuilt')?.value || 2000, 10),
        YearRemodAdd: parseInt(document.getElementById('YearRemodAdd')?.value || 2000, 10),
        BedroomAbvGr: bedrooms,
        KitchenAbvGr: 1,
        TotRmsAbvGrd: bedrooms + fullBath + 3,
        FullBath: fullBath,
        HalfBath: parseInt(document.getElementById('HalfBath')?.value || 1, 10),
        Fireplaces: parseInt(document.getElementById('Fireplaces')?.value || 1, 10),
        GarageCars: parseInt(document.getElementById('GarageCars')?.value || 2, 10),
        GarageArea: parseInt(document.getElementById('GarageArea')?.value || 500, 10),
        Neighborhood: document.getElementById('Neighborhood')?.value || 'NAmes',
        MSZoning: document.getElementById('MSZoning')?.value || 'RL',
        WoodDeckSF: parseInt(document.getElementById('WoodDeckSF')?.value || 100, 10),
        OpenPorchSF: parseInt(document.getElementById('OpenPorchSF')?.value || 50, 10),
        LotFrontage: Math.round(Math.sqrt(Math.max(1000, lotArea)) / 2)
    };
}

async function refreshSecurityStatus() {
    try {
        const response = await fetch(`${API_BASE}/api/security-status`);
        if (!response.ok) return;
        const status = await response.json();
        const verified = Boolean(status.model_integrity && status.model_integrity.verified);

        const badgeMini = document.getElementById('integrityBadgeMini');
        if (badgeMini) {
            badgeMini.textContent = verified ? 'SHA-256 OK' : 'TAMPERED';
            badgeMini.className = `status-pill ${verified ? 'verified' : 'tampered'}`;
        }

        const rateMini = document.getElementById('rateLimitMini');
        if (rateMini && status.rate_limit) {
            rateMini.textContent = `${status.rate_limit.remaining} / ${status.rate_limit.max_requests}`;
        }

        const blockedMini = document.getElementById('blockedMini');
        if (blockedMini && status.stats) {
            blockedMini.textContent = `${status.stats.blocked_requests} / ${status.stats.anomalies_flagged}`;
        }

        const secIntegrity = document.getElementById('sec-integrity');
        if (secIntegrity) secIntegrity.textContent = verified ? 'Verified' : 'TAMPERED';

        const secRate = document.getElementById('sec-ratelimit');
        if (secRate && status.rate_limit) {
            secRate.textContent = `${status.rate_limit.remaining} / ${status.rate_limit.max_requests}`;
        }

        const secBlocked = document.getElementById('sec-blocked');
        if (secBlocked && status.stats) secBlocked.textContent = status.stats.blocked_requests;

        const secPoison = document.getElementById('sec-poison-blocked');
        if (secPoison && status.stats) secPoison.textContent = status.stats.poisoned_feedback_blocked;

        renderManifestTable(status.model_integrity?.files || {});
        renderSecurityLogs(status.recent_events || []);
    } catch (err) {
        const badgeMini = document.getElementById('integrityBadgeMini');
        if (badgeMini) {
            badgeMini.textContent = 'Offline';
            badgeMini.className = 'status-pill tampered';
        }
    }
}

function renderManifestTable(filesMap) {
    const tbody = document.getElementById('manifestTableBody');
    if (!tbody) return;
    tbody.textContent = '';

    const entries = Object.entries(filesMap);
    if (!entries.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 3;
        td.className = 'empty-text';
        td.textContent = 'Manifest data unavailable.';
        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
    }

    entries.forEach(([filename, info]) => {
        const tr = document.createElement('tr');
        const tdName = document.createElement('td');
        tdName.textContent = filename;

        const tdHash = document.createElement('td');
        tdHash.textContent = info.sha256_prefix || info.actual_prefix || 'N/A';

        const tdStatus = document.createElement('td');
        const pill = document.createElement('span');
        const isOk = info.status === 'VERIFIED';
        pill.className = `status-pill ${isOk ? 'verified' : 'tampered'}`;
        pill.textContent = info.status;
        tdStatus.appendChild(pill);

        tr.appendChild(tdName);
        tr.appendChild(tdHash);
        tr.appendChild(tdStatus);
        tbody.appendChild(tr);
    });
}

function renderSecurityLogs(events) {
    const list = document.getElementById('securityLogList');
    if (!list) return;
    list.textContent = '';

    if (!events.length) {
        const li = document.createElement('li');
        li.className = 'log-empty';
        li.textContent = 'No security events recorded yet.';
        list.appendChild(li);
        return;
    }

    events.slice(0, 15).forEach(ev => {
        const li = document.createElement('li');
        li.className = `log-sev-${ev.severity || 'INFO'}`;
        const strong = document.createElement('strong');
        strong.textContent = `[${ev.timestamp}] ${ev.event_type}: `;
        const span = document.createElement('span');
        span.textContent = ev.detail;
        li.appendChild(strong);
        li.appendChild(span);
        list.appendChild(li);
    });
}

function showSimResult(message, isBlocked) {
    const box = document.getElementById('simResultBox');
    if (!box) return;
    box.textContent = message;
    box.className = `sim-result-box ${isBlocked ? 'blocked' : 'allowed'}`;
    box.style.display = 'block';
}

// ==================== EVENT LISTENERS ====================
document.addEventListener('DOMContentLoaded', function() {
    // Load home stats, admin session state, and security status on initial load
    loadHomeStats();
    checkAdminSession();
    refreshSecurityStatus();
    
    // Star rating setup for feedback modal
    document.addEventListener('click', function(e) {
        if (e.target.classList && e.target.classList.contains('star')) {
            const rating = e.target.getAttribute('data-rating');
            document.querySelectorAll('.star').forEach(star => {
                if (star.getAttribute('data-rating') <= rating) {
                    star.classList.add('active');
                } else {
                    star.classList.remove('active');
                }
            });
        }
    });

    // Prediction form handler
    const form = document.getElementById('predictionForm');
    const resultDiv = document.getElementById('result');
    const errorDiv = document.getElementById('error');
    const priceSpan = document.getElementById('price');
    const rangeSpan = document.getElementById('range');
    const securityRiskBadge = document.getElementById('securityRiskBadge');
    const errorMessageSpan = document.getElementById('errorMessage');
    const predictBtn = document.querySelector('.predict-btn');

    if (form) {
        form.addEventListener('submit', async function(e) {
            e.preventDefault();
            if (resultDiv) resultDiv.style.display = 'none';
            if (errorDiv) errorDiv.style.display = 'none';

            const formData = getCurrentPredictorPayload();

            if (predictBtn) {
                predictBtn.textContent = 'Analyzing & Predicting...';
                predictBtn.disabled = true;
            }

            try {
                const response = await fetch(`${API_BASE}/predict`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(formData)
                });

                const data = await response.json();

                if (data.security) {
                    const lastRiskMini = document.getElementById('lastRiskMini');
                    if (lastRiskMini) {
                        const sc = data.security.risk_score !== undefined ? `${data.security.risk_score}/100 ` : '';
                        lastRiskMini.textContent = `${sc}(${data.security.risk_level || 'LOW'})`;
                    }
                }

                if (response.ok && data.success) {
                    if (priceSpan) priceSpan.textContent = data.formatted_price;
                    if (rangeSpan) rangeSpan.textContent = `${data.confidence_range.formatted_lower} - ${data.confidence_range.formatted_upper}`;
                    if (securityRiskBadge && data.security) {
                        const lvl = (data.security.risk_level || 'LOW').toLowerCase();
                        securityRiskBadge.className = `security-badge ${lvl}`;
                        securityRiskBadge.textContent = `Risk Score: ${data.security.risk_score}/100 (${data.security.risk_level})`;
                    }
                    if (resultDiv) resultDiv.style.display = 'block';
                    if (priceSpan) priceSpan.classList.add('pulse');
                    setTimeout(() => priceSpan?.classList.remove('pulse'), 1000);
                    if (resultDiv) resultDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

                    if (document.getElementById('history-tab')?.classList.contains('active')) {
                        loadHistory();
                        loadHistoryStats();
                    }
                } else {
                    const prefix = data.blocked_by ? `[${data.blocked_by}] ` : '';
                    if (errorMessageSpan) errorMessageSpan.textContent = `${prefix}${data.error || 'Prediction failed'}`;
                    if (errorDiv) errorDiv.style.display = 'block';
                }
            } catch (error) {
                if (errorMessageSpan) errorMessageSpan.textContent = 'Cannot connect to server. Make sure Flask is running on port 5000';
                if (errorDiv) errorDiv.style.display = 'block';
                console.error(error);
            } finally {
                if (predictBtn) {
                    predictBtn.textContent = 'Predict Price';
                    predictBtn.disabled = false;
                }
                refreshSecurityStatus();
            }
        });
    }

    // Attack Simulation Buttons (Tab 6: AI Security)
    const simAdversarialBtn = document.getElementById('simAdversarialBtn');
    const simInjectionBtn = document.getElementById('simInjectionBtn');
    const simPoisonFeedbackBtn = document.getElementById('simPoisonFeedbackBtn');
    const simExtractionBtn = document.getElementById('simExtractionBtn');
    const simUnauthDeleteBtn = document.getElementById('simUnauthDeleteBtn');

    if (simAdversarialBtn) {
        simAdversarialBtn.addEventListener('click', async function() {
            const payload = getCurrentPredictorPayload();
            payload.GrLivArea = 9500;
            payload['1stFlrSF'] = 9000;
            payload['2ndFlrSF'] = 500;
            payload.LotArea = 190000;
            payload.TotalBsmtSF = 9000;
            payload.OverallQual = 1;
            payload.BedroomAbvGr = 10;
            payload.GarageCars = 6;
            payload.GarageArea = 2400;
            try {
                const resp = await fetch(`${API_BASE}/predict`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const body = await resp.json();
                showSimResult(`HTTP ${resp.status} [${body.blocked_by || 'STATUS'}]: ${body.error || 'Allowed'}`, !resp.ok);
            } catch (e) {
                showSimResult('Server unreachable on port 5000.', true);
            }
            refreshSecurityStatus();
        });
    }

    if (simInjectionBtn) {
        simInjectionBtn.addEventListener('click', async function() {
            const payload = getCurrentPredictorPayload();
            payload.Neighborhood = "<script>alert('xss')</script> OR 1=1--";
            try {
                const resp = await fetch(`${API_BASE}/predict`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const body = await resp.json();
                showSimResult(`HTTP ${resp.status} [${body.blocked_by || 'STATUS'}]: ${body.error || 'Allowed'}`, !resp.ok);
            } catch (e) {
                showSimResult('Server unreachable on port 5000.', true);
            }
            refreshSecurityStatus();
        });
    }

    if (simPoisonFeedbackBtn) {
        simPoisonFeedbackBtn.addEventListener('click', async function() {
            try {
                let targetId = null;
                const histResp = await fetch(`${API_BASE}/api/history`);
                const histData = await histResp.json();
                if (histData.history && histData.history.length > 0) {
                    targetId = histData.history[0].id;
                } else {
                    const predResp = await fetch(`${API_BASE}/predict`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(getCurrentPredictorPayload())
                    });
                    const predData = await predResp.json();
                    targetId = predData.prediction_id;
                }

                const resp = await fetch(`${API_BASE}/api/feedback/${targetId || 1}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ actual_price: 1950000, user_rating: 1 })
                });
                const body = await resp.json();
                showSimResult(`HTTP ${resp.status} [${body.blocked_by || 'STATUS'}]: ${body.error || body.message}`, !resp.ok);
            } catch (e) {
                showSimResult('Server unreachable on port 5000.', true);
            }
            refreshSecurityStatus();
        });
    }

    if (simExtractionBtn) {
        simExtractionBtn.addEventListener('click', async function() {
            simExtractionBtn.disabled = true;
            const payload = getCurrentPredictorPayload();
            let hitLimit = false;
            for (let i = 0; i < 14; i++) {
                try {
                    const resp = await fetch(`${API_BASE}/predict`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    });
                    const body = await resp.json();
                    if (resp.status === 429) {
                        showSimResult(`HTTP 429 [${body.blocked_by}]: ${body.error}`, true);
                        hitLimit = true;
                        break;
                    }
                } catch (e) {
                    showSimResult('Server unreachable on port 5000.', true);
                    break;
                }
            }
            if (!hitLimit) {
                showSimResult('Burst finished; click once more to exceed 12 req/30s window.', false);
            }
            simExtractionBtn.disabled = false;
            refreshSecurityStatus();
        });
    }

    if (simUnauthDeleteBtn) {
        simUnauthDeleteBtn.addEventListener('click', async function() {
            try {
                const resp = await fetch(`${API_BASE}/api/history/clear`, {
                    method: 'DELETE'
                });
                const body = await resp.json();
                showSimResult(`HTTP ${resp.status} [${body.blocked_by || 'AUTH'}]: ${body.error}`, !resp.ok);
            } catch (e) {
                showSimResult('Server unreachable on port 5000.', true);
            }
            refreshSecurityStatus();
        });
    }

    // Input validation on change/blur (prevents overwriting mid-keystroke)
    const inputs = document.querySelectorAll('input[type="number"]');
    inputs.forEach(input => {
        input.addEventListener('change', function() {
            const min = parseFloat(this.min);
            const max = parseFloat(this.max);
            let value = parseFloat(this.value);
            if (isNaN(value)) value = min;
            if (value < min) this.value = min;
            if (value > max) this.value = max;
        });
    });
});
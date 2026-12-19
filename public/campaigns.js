// TD Campaigns JavaScript
// Initialize when campaigns page loads
document.addEventListener('DOMContentLoaded', function() {
    // Check if we're on the campaigns page
    const campaignsTable = document.getElementById('campaigns-table');
    if (!campaignsTable) return;
    
    // Sample data - will be loaded from API
    let campaignsData = JSON.parse(localStorage.getItem('td_campaigns') || '[]');
    let editedCampaignId = null;
    
    // Render campaigns table
    function renderCampaigns() {
        const tableBody = document.getElementById('campaigns-table');
        
        if (!campaignsData || campaignsData.length === 0) {
            tableBody.innerHTML = `
                <tr class="empty-state">
                    <td colspan="5" class="empty-state-cell">
                        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="15" y1="9" x2="9" y2="15"></line>
                            <line x1="9" y1="15" x2="15" y2="9"></line>
                        </svg>
                        <p>No campaigns found</p>
                        <p class="sub-text">Create your first campaign to get started.</p>
                    </td>
                </tr>
            `;
            return;
        }
        
        tableBody.innerHTML = campaignsData.map(function(campaign) {
            const statusClass = 'status-' + campaign.status;
            const audienceSize = campaign.audience ? campaign.audience.length : 0;
            return `
                <tr>
                    <td>
                        <div class="campaign-name">${escapeHtml(campaign.name)}</div>
                        <div class="campaign-type small-text">${campaign.type}</div>
                    </td>
                    <td><span class="audience-badge">${audienceSize}</span></td>
                    <td><span class="status-badge ${statusClass}">${formatStatus(campaign.status)}</span></td>
                    <td class="small-text">${formatDate(campaign.createdAt)}</td>
                    <td>
                        <div class="action-buttons">
                            <button class="btn-view" data-id="${campaign.id}" title="View">👁️</button>
                            <button class="btn-edit" data-id="${campaign.id}" title="Edit">✎</button>
                            <button class="btn-delete" data-id="${campaign.id}" title="Delete">✕</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }
    
    // Format status
    function formatStatus(status) {
        const map = { draft: 'Draft', sent: 'Running', active: 'Running', paused: 'Paused', completed: 'Completed', cancelled: 'Cancelled' };
        return map[status] || status;
    }
    
    // Format date
    function formatDate(dateString) {
        if (!dateString) return '—';
        return new Date(dateString).toLocaleDateString();
    }
    
    // Escape HTML
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    // Setup event listeners
    function setupListeners() {
        // View campaign
        document.querySelectorAll('.btn-view').forEach(function(btn) {
            btn.addEventListener('click', function() {
                const campaignId = this.getAttribute('data-id');
                // Navigate to detail view
                showDetail(campaignId);
            });
        });
        
        // Edit campaign
        document.querySelectorAll('.btn-edit').forEach(function(btn) {
            btn.addEventListener('click', function() {
                const campaignId = this.getAttribute('data-id');
                showEdit(campaignId);
            });
        });
        
        // Delete campaign with confirmation
        document.querySelectorAll('.btn-delete').forEach(function(btn) {
            btn.addEventListener('click', function() {
                const campaignId = this.getAttribute('data-id');
                if (confirm('Are you sure you want to delete this campaign? This cannot be undone.')) {
                    deleteCampaign(campaignId);
                }
            });
        });
    }
    
    // Show detail view
    function showDetail(campaignId) {
        const campaign = campaignsData.find(function(c) { return c.id === campaignId; });
        if (!campaign) return;
        
        // In a full implementation, this would show a modal or navigate to a detail page
        alert('Viewing campaign: ' + campaign.name);
    }
    
    // Show edit form
    function showEdit(campaignId) {
        const campaign = campaignsData.find(function(c) { return c.id === campaignId; });
        if (!campaign) return;
        
        // Pre-fill form with campaign data
        document.getElementById('campaign-name').value = campaign.name;
        document.getElementById('campaign-description').value = campaign.description || '';
        document.getElementById('campaign-type').value = campaign.type || 'email';
        
        // Show the create form screen
        document.getElementById('create-campaign-screen').style.display = 'block';
        document.getElementById('campaigns-table').style.display = 'none';
        editedCampaignId = campaignId;
    }
    
    // Delete campaign
    function deleteCampaign(campaignId) {
        // Remove from local data
        campaignsData = campaignsData.filter(function(c) { return c.id !== campaignId; });
        localStorage.setItem('td_campaigns', JSON.stringify(campaignsData));
        renderCampaigns();
        setupListeners();
    }
    
    // Initialize
    renderCampaigns();
    setupListeners();
});
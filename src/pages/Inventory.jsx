import React, { useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { StoreContext } from '../context/StoreContext';
import { 
  Package, Plus, Trash2, Edit2, X, Monitor, Server, 
  Wrench, ChevronRight, Search, Download, TrendingUp, 
  AlertTriangle, Check, FileSpreadsheet, DollarSign, Layers, Tag, Clock
} from 'lucide-react';
import { generateStockReportPDF } from '../utils/pdfGenerator';
import { exportToExcel } from '../utils/export';
import CustomSelect from '../components/CustomSelect';

const Inventory = () => {
  const { inventory = [], invoices = [], addInventoryItem, deleteInventoryItem, updateInventoryItem, confirmAction, stockTransfers = [], addStockTransfer, updateStockTransferStatus, deleteStockTransfer, showNotification } = useContext(StoreContext) || {};
  const [showModal, setShowModal] = useState(false);
  const [showSTModal, setShowSTModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [activeTab, setActiveTab] = useState('catalog'); // 'catalog' | 'stock' | 'transfers'

  // Stock Transfer Form State
  const [stForm, setStForm] = useState({
    sourceLocation: 'Main Central Warehouse',
    destinationLocation: 'Colombo 03 Gym Branch',
    notes: '',
    items: [{ itemName: '', quantity: 1 }]
  });

  // --- SALES & UNITS SOLD LINKAGE CALCULATIONS ---
  const itemSalesMap = React.useMemo(() => {
    const map = {}; // itemID/Name -> { unitsSold, salesRevenue }
    invoices.forEach(inv => {
      if (inv.status === 'Paid' || inv.status === 'Sent' || inv.status === 'Partially Paid') {
        (inv.items || []).forEach(lineItem => {
          if (!lineItem || lineItem.isDiscount) return;
          const key = lineItem.id || lineItem.name;
          const qty = Number(lineItem.quantity || 1);
          const price = Number(lineItem.price || 0);
          
          if (!map[key]) map[key] = { unitsSold: 0, salesRevenue: 0 };
          map[key].unitsSold += qty;
          map[key].salesRevenue += price * qty;
        });
      }
    });
    return map;
  }, [invoices]);

  // --- VALUATION METRICS CALCULATIONS ---
  const stockMetrics = React.useMemo(() => {
    let totalRetail = 0;
    let totalCost = 0;
    let lowStockCount = 0;
    let totalUnitsSold = 0;
    let totalSalesRevenue = 0;

    inventory.forEach(item => {
      const qty = item.stock || 0;
      const price = item.price || 0;
      const cost = item.costPrice || 0;
      const reorder = item.reorderLevel || 5;

      const isVirtual = item.type === 'Service' || item.type === 'Software' || item.type === 'Software Solution';
      if (!isVirtual) {
        totalRetail += price * qty;
        totalCost += cost * qty;
      }

      if (item.type === 'Hardware' && qty <= reorder) {
        lowStockCount++;
      }

      const salesData = itemSalesMap[item.id] || itemSalesMap[item.name] || { unitsSold: 0, salesRevenue: 0 };
      totalUnitsSold += salesData.unitsSold;
      totalSalesRevenue += salesData.salesRevenue;
    });

    const potentialProfit = totalRetail - totalCost;
    const overallMarginPct = totalRetail > 0 ? Math.round((potentialProfit / totalRetail) * 100) : 0;

    return { totalRetail, totalCost, potentialProfit, overallMarginPct, lowStockCount, totalUnitsSold, totalSalesRevenue };
  }, [inventory, itemSalesMap]);

  const handleExportStockExcel = () => {
    const data = inventory.map(item => {
      const qty = item.stock || 0;
      const price = item.price || 0;
      const cost = item.costPrice || 0;
      const margin = price - cost;
      return {
        'Item Description': item.name,
        'Category': item.type,
        'Selling Price (LKR)': price,
        'Cost Price (LKR)': cost,
        'Unit Margin (LKR)': margin,
        'In Stock': qty,
        'Reorder Level': item.reorderLevel || 5,
        'Total Cost Value (LKR)': cost * qty,
        'Total Retail Value (LKR)': price * qty,
        'Potential Stock Profit (LKR)': margin * qty
      };
    });
    exportToExcel('Stock_Valuation_Report', data);
  };

  const getTypeIcon = (type) => {
    switch (type) {
      case 'Software': return <Monitor size={20} color="var(--accent-primary)" />;
      case 'Hardware': return <Server size={20} color="var(--warning)" />;
      case 'Service': return <Wrench size={20} color="var(--success)" />;
      default: return <Package size={20} color="var(--text-muted)" />;
    }
  };

  const getTypeBadgeClass = (type) => {
    switch (type) {
      case 'Software': return 'badge-primary';
      case 'Hardware': return 'badge-warning';
      case 'Service': return 'badge-success';
      default: return 'badge-neutral';
    }
  };

  const handleUpdateStock = (id, newStock) => {
    const val = Math.max(0, parseInt(newStock) || 0);
    updateInventoryItem(id, { stock: val });
  };

  const filteredInventory = inventory.filter(item => {
    const matchesSearch = (item.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (item.type || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter === 'All' || item.type === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  return (
    <div style={{ animation: 'fadeIn 0.6s cubic-bezier(0.4, 0, 0.2, 1)' }}>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div>
          <h1 className="h1 mb-2">Inventory & Stock Management</h1>
          <p className="text-secondary" style={{ fontSize: '1rem' }}>Manage product catalog, cost prices, selling margins, and real-time stock balance valuation.</p>
        </div>
        <div className="flex gap-3">
          <button 
            type="button"
            className="btn btn-secondary" 
            style={{ padding: '12px 20px', height: '44px', color: 'var(--success)', position: 'relative', zIndex: 2 }}
            onClick={handleExportStockExcel}
          >
            <FileSpreadsheet size={18} /> Excel Report
          </button>
          <button 
            type="button"
            className="btn btn-secondary" 
            style={{ padding: '12px 20px', height: '44px', position: 'relative', zIndex: 2 }}
            onClick={() => generateStockReportPDF(inventory)}
          >
            <Download size={18} /> PDF Report
          </button>
          <button 
            type="button"
            className="btn btn-primary" 
            style={{ padding: '12px 24px', height: '44px', position: 'relative', zIndex: 2 }} 
            onClick={() => { setEditingItem(null); setShowModal(true); }}
          >
            <Plus size={18} /> Register Item
          </button>
        </div>
      </div>

      {/* VALUATION & SALES SUMMARY METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <div className="glass-panel hover-lift" style={{ padding: '18px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
            Stock Retail Value
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>
            LKR {stockMetrics.totalRetail.toLocaleString()}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Available catalog
          </div>
        </div>

        <div className="glass-panel hover-lift" style={{ padding: '18px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
            Stock Cost Value
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--warning)', fontFamily: 'var(--font-display)' }}>
            LKR {stockMetrics.totalCost.toLocaleString()}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            At acquisition cost
          </div>
        </div>

        <div className="glass-panel hover-lift" style={{ padding: '18px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
            Total Sales Units
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--accent-primary)', fontFamily: 'var(--font-display)' }}>
            {stockMetrics.totalUnitsSold} Units
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--accent-primary)', marginTop: '4px', fontWeight: 700 }}>
            LKR {stockMetrics.totalSalesRevenue.toLocaleString()} Revenue
          </div>
        </div>

        <div className="glass-panel hover-lift" style={{ padding: '18px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
            Potential Profit
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--success)', fontFamily: 'var(--font-display)' }}>
            LKR {stockMetrics.potentialProfit.toLocaleString()}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--success)', marginTop: '4px', fontWeight: 700 }}>
            {stockMetrics.overallMarginPct}% Margin
          </div>
        </div>

        <div className="glass-panel hover-lift" style={{ padding: '18px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
            Reorder Alerts
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: stockMetrics.lowStockCount > 0 ? 'var(--danger)' : 'var(--success)', fontFamily: 'var(--font-display)' }}>
            {stockMetrics.lowStockCount} Items
          </div>
          <div style={{ fontSize: '0.7rem', color: stockMetrics.lowStockCount > 0 ? 'var(--danger)' : 'var(--text-muted)', marginTop: '4px', fontWeight: 600 }}>
            {stockMetrics.lowStockCount > 0 ? 'Requires stock reorder' : 'All stock healthy'}
          </div>
        </div>
      </div>

      {/* Tabs Sub-Navigation */}
      <div style={{ 
        display: 'flex', 
        gap: '8px', 
        marginBottom: '24px', 
        background: 'rgba(255,255,255,0.02)', 
        padding: '6px', 
        borderRadius: '14px',
        width: 'fit-content',
        border: '1px solid var(--panel-border)'
      }}>
        <button 
          type="button"
          onClick={() => setActiveTab('catalog')}
          style={{
            padding: '10px 24px',
            borderRadius: '10px',
            fontSize: '0.9rem',
            fontWeight: 700,
            background: activeTab === 'catalog' ? 'var(--accent-primary)' : 'transparent',
            color: activeTab === 'catalog' ? 'white' : 'var(--text-muted)',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            position: 'relative',
            zIndex: 2
          }}
        >
          <Package size={16} /> Product Catalog
        </button>
        <button 
          type="button"
          onClick={() => setActiveTab('stock')}
          style={{
            padding: '10px 24px',
            borderRadius: '10px',
            fontSize: '0.9rem',
            fontWeight: 700,
            background: activeTab === 'stock' ? 'var(--accent-primary)' : 'transparent',
            color: activeTab === 'stock' ? 'white' : 'var(--text-muted)',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            position: 'relative',
            zIndex: 2
          }}
        >
          <TrendingUp size={16} /> Stock & Valuation Table
        </button>
        <button 
          type="button"
          onClick={() => setActiveTab('transfers')}
          style={{
            padding: '10px 24px',
            borderRadius: '10px',
            fontSize: '0.9rem',
            fontWeight: 700,
            background: activeTab === 'transfers' ? 'var(--accent-primary)' : 'transparent',
            color: activeTab === 'transfers' ? 'white' : 'var(--text-muted)',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            position: 'relative',
            zIndex: 2
          }}
        >
          <Layers size={16} /> Multi-Branch Transfers ({stockTransfers.length})
        </button>
      </div>

      {/* Search Toolbar */}
      <div className="glass-panel" style={{ padding: '16px 24px', marginBottom: '24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: '100%', maxWidth: '440px', flex: '1 1 auto' }}>
          <Search size={18} style={{ position: 'absolute', left: '16px', top: '12px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="form-input"
            placeholder={`Search ${activeTab === 'catalog' ? 'catalog items' : 'stock balance'}...`}
            style={{ paddingLeft: '48px', height: '42px', background: 'var(--subtle-bg)' }}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-3">
          <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>Category:</label>
          <CustomSelect 
            value={categoryFilter}
            onChange={val => setCategoryFilter(val)}
            options={[
              { value: 'All', label: 'All Categories' },
              { value: 'Hardware', label: 'Hardware' },
              { value: 'Software', label: 'Software' },
              { value: 'Service', label: 'Service' }
            ]}
            style={{ width: '160px', height: '42px' }}
          />
        </div>
      </div>

      {activeTab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredInventory.length === 0 ? (
            <EmptyState message="No products matching your search criteria." />
          ) : (
            filteredInventory.map(item => (
              <InventoryCard 
                key={item.id} 
                item={item} 
                onEdit={() => { setEditingItem(item); setShowModal(true); }}
                onDelete={() => {
                  if (confirmAction) {
                    confirmAction({
                      title: 'Delete Inventory Item',
                      message: `Are you sure you want to permanently remove "${item.name}"?`,
                      confirmText: 'Delete Item',
                      onConfirm: () => deleteInventoryItem(item.id)
                    });
                  } else if (window.confirm(`Permanently remove ${item.name}?`)) {
                    deleteInventoryItem(item.id);
                  }
                }}
                getTypeIcon={getTypeIcon}
                getTypeBadgeClass={getTypeBadgeClass}
              />
            ))
          )}
        </div>
      )}

      {activeTab === 'stock' && (
        <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="overflow-x-auto">
            <table className="app-table">
              <thead>
                <tr>
                  <th>Product Item</th>
                  <th>Category</th>
                  <th>Fee Type</th>
                  <th>Cost Price</th>
                  <th>Selling Price</th>
                  <th>Unit Profit</th>
                  <th>Units Sold (Sales)</th>
                  <th>In Stock</th>
                  <th>Stock Cost</th>
                  <th>Retail Value</th>
                  <th>Potential Profit</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan="12" style={{ textAlign: 'center', padding: '80px 0' }}>
                      <EmptyState message="No stock items registered." />
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map(item => (
                    <StockRow 
                      key={item.id} 
                      item={item} 
                      salesData={itemSalesMap[item.id] || itemSalesMap[item.name] || { unitsSold: 0, salesRevenue: 0 }}
                      onUpdateStock={handleUpdateStock}
                      getTypeIcon={getTypeIcon}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MULTI-BRANCH STOCK TRANSFERS */}
      {activeTab === 'transfers' && (
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Multi-Branch Stock Transfers
              </h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Inter-branch stock transfer orders between central warehouse and gym locations.
              </p>
            </div>
            <button className="btn btn-primary" onClick={() => setShowSTModal(true)}>
              <Plus size={16} /> New Stock Transfer
            </button>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>TRANSFER #</th>
                  <th>SOURCE LOCATION</th>
                  <th>DESTINATION BRANCH</th>
                  <th>DATE</th>
                  <th>ITEMS</th>
                  <th>STATUS</th>
                  <th style={{ textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {stockTransfers.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                      No inter-branch stock transfers logged.
                    </td>
                  </tr>
                ) : (
                  stockTransfers.map(st => (
                    <tr key={st.id}>
                      <td style={{ fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                        {st.transferNumber}
                      </td>
                      <td style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                        {st.sourceLocation}
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--accent-secondary)' }}>
                        {st.destinationLocation}
                      </td>
                      <td style={{ fontSize: '0.85rem' }}>
                        {st.requestDate}
                      </td>
                      <td>
                        <div style={{ fontSize: '0.82rem' }}>
                          {(st.items || []).map(i => `${i.itemName} (x${i.quantity})`).join(', ')}
                        </div>
                      </td>
                      <td>
                        <span style={{
                          fontSize: '0.75rem', fontWeight: 800, padding: '3px 10px', borderRadius: '6px',
                          background: st.status === 'Received' ? 'rgba(34, 197, 94, 0.14)' : st.status === 'In Transit' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(148, 163, 184, 0.14)',
                          color: st.status === 'Received' ? 'var(--success)' : st.status === 'In Transit' ? 'var(--warning)' : 'var(--text-muted)'
                        }}>
                          {st.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="flex items-center justify-end gap-2">
                          {st.status !== 'Received' && (
                            <button 
                              className="btn btn-secondary btn-sm"
                              style={{ color: 'var(--success)', border: '1px solid rgba(34, 197, 94, 0.3)' }}
                              onClick={() => updateStockTransferStatus(st.id, 'Received')}
                            >
                              Mark Received
                            </button>
                          )}
                          <button 
                            className="btn btn-secondary btn-sm"
                            style={{ color: 'var(--danger)', padding: '6px' }}
                            onClick={() => deleteStockTransfer(st.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showModal && (
        <InventoryModal
          onClose={() => { setShowModal(false); setEditingItem(null); }}
          onSave={(data) => {
            if (editingItem) updateInventoryItem(editingItem.id, data);
            else addInventoryItem(data);
          }}
          initialData={editingItem}
        />
      )}

      {/* MODAL: NEW STOCK TRANSFER */}
      {showSTModal && typeof document !== 'undefined' && createPortal(
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(10px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999999,
          padding: '20px', animation: 'backdropFade 0.14s ease-out'
        }}>
          <div className="glass-panel" style={{
            width: '100%', maxWidth: '540px', padding: 0, borderRadius: '20px',
            border: '1px solid var(--panel-border)', boxShadow: '0 30px 70px rgba(0,0,0,0.7)',
            animation: 'modalPop 0.16s cubic-bezier(0.16, 1, 0.3, 1)'
          }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Issue Stock Transfer Order
              </h3>
              <button onClick={() => setShowSTModal(false)} className="btn btn-secondary" style={{ padding: '6px' }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={(e) => {
              e.preventDefault();
              addStockTransfer(stForm);
              setShowSTModal(false);
            }} style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="form-label">SOURCE WAREHOUSE</label>
                  <input 
                    type="text"
                    className="form-input"
                    value={stForm.sourceLocation}
                    onChange={(e) => setStForm({ ...stForm, sourceLocation: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">DESTINATION BRANCH</label>
                  <input 
                    type="text"
                    className="form-input"
                    value={stForm.destinationLocation}
                    onChange={(e) => setStForm({ ...stForm, destinationLocation: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="form-label">ITEM & QUANTITY</label>
                <div className="flex gap-2">
                  <input 
                    type="text"
                    className="form-input"
                    placeholder="Item / Hardware Name"
                    value={stForm.items[0]?.itemName || ''}
                    onChange={(e) => {
                      const items = [...stForm.items];
                      items[0].itemName = e.target.value;
                      setStForm({ ...stForm, items });
                    }}
                    style={{ flex: 2 }}
                    required
                  />
                  <input 
                    type="number"
                    className="form-input"
                    placeholder="Qty"
                    value={stForm.items[0]?.quantity || 1}
                    onChange={(e) => {
                      const items = [...stForm.items];
                      items[0].quantity = Number(e.target.value) || 1;
                      setStForm({ ...stForm, items });
                    }}
                    style={{ width: '90px' }}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="form-label">TRANSFER NOTES</label>
                <textarea 
                  className="form-textarea"
                  rows="2"
                  value={stForm.notes}
                  onChange={(e) => setStForm({ ...stForm, notes: e.target.value })}
                />
              </div>

              <div className="flex justify-end gap-3">
                <button type="button" className="btn btn-secondary" onClick={() => setShowSTModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Dispatch Transfer</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const InventoryCard = ({ item, onEdit, onDelete, getTypeIcon, getTypeBadgeClass }) => {
  const sellingPrice = Number(item.price) || 0;
  const costPrice = Number(item.costPrice) || 0;
  const margin = sellingPrice - costPrice;
  const marginPct = sellingPrice > 0 ? Math.round((margin / sellingPrice) * 100) : 0;
  const isLowStock = item.type === 'Hardware' && (item.stock || 0) <= (item.reorderLevel || 5);

  return (
    <div className="glass-panel hover-lift" style={{ display: 'flex', flexDirection: 'column', padding: '24px', gap: '16px' }}>
      <div className="flex justify-between items-start">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
           <div style={{
             width: '44px', height: '44px', borderRadius: '12px',
             background: 'var(--subtle-bg)', border: '1px solid var(--subtle-border)',
             display: 'flex', alignItems: 'center', justifyContent: 'center'
           }}>
             {getTypeIcon(item.type)}
           </div>
           <div>
             <h3 className="h3" style={{ fontSize: '1.05rem', marginBottom: '4px', lineHeight: '1.2' }}>{item.name}</h3>
             <span style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: 'var(--text-muted)', opacity: 0.7 }}>PID-{item.id.slice(0, 6).toUpperCase()}</span>
           </div>
        </div>
      </div>

      <div style={{ flex: 1 }}>
         <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.5', margin: 0, minHeight: '36px' }}>
           {item.desc ? (item.desc.length > 90 ? item.desc.substring(0, 90) + '...' : item.desc) : 'No description provided.'}
         </p>
      </div>

      {/* Pricing & Margins Card Box */}
      <div style={{ background: 'var(--subtle-bg)', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--subtle-border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', paddingBottom: '6px', borderBottom: '1px solid var(--subtle-border)' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--success)', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>Item Selling Price:</span>
          <span style={{ fontWeight: 850, color: 'var(--text-primary)', fontSize: '1.05rem', fontFamily: 'var(--font-display)', whiteSpace: 'nowrap' }}>
            {item.type === 'Service' && sellingPrice === 0 ? 'Custom / Variable' : `LKR ${sellingPrice.toLocaleString()}`}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.8rem' }}>
          <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Stock Cost Price:</span>
          <span style={{ fontWeight: 700, color: 'var(--warning)', whiteSpace: 'nowrap' }}>LKR {costPrice.toLocaleString()}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', paddingTop: '4px' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>Unit Margin:</span>
          <span style={{ fontWeight: 800, color: margin >= 0 ? 'var(--success)' : 'var(--danger)', whiteSpace: 'nowrap' }}>
            LKR {margin.toLocaleString()} ({marginPct}%)
          </span>
        </div>
      </div>

      <div style={{ borderTop: '1px solid var(--panel-border)', paddingTop: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
         <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
           <span className={`badge ${getTypeBadgeClass(item.type)}`} style={{ fontSize: '0.68rem', padding: '3px 8px' }}>
             {item.type}
           </span>
           <span style={{ 
             fontSize: '0.68rem', 
             fontWeight: 700, 
             padding: '2px 8px', 
             borderRadius: '6px', 
             background: 'rgba(99, 102, 241, 0.12)', 
             color: 'var(--accent-primary)', 
             border: '1px solid rgba(99, 102, 241, 0.25)', 
             display: 'inline-flex', 
             alignItems: 'center', 
             gap: '3px' 
           }}>
             <Clock size={10} />
             {item.billingCycle || (item.type === 'Hardware' ? 'One-Time' : 'Annual')}
           </span>
           {isLowStock && (
             <span className="badge badge-danger" style={{ fontSize: '0.65rem' }}>Low Stock</span>
           )}
         </div>
         
         <div className="flex gap-2">
            <button className="btn btn-secondary" style={{ padding: '8px', background: 'var(--subtle-bg)' }} onClick={onEdit} title="Edit Item">
              <Edit2 size={15} />
            </button>
            <button className="btn btn-secondary" style={{ padding: '8px', background: 'var(--subtle-bg)', color: 'var(--danger)' }} onClick={onDelete} title="Delete Item">
              <Trash2 size={15} />
            </button>
         </div>
      </div>
    </div>
  );
};

const StockRow = ({ item, salesData = { unitsSold: 0, salesRevenue: 0 }, onUpdateStock, getTypeIcon }) => {
  const sellingPrice = Number(item.price) || 0;
  const costPrice = Number(item.costPrice) || 0;
  const unitProfit = sellingPrice - costPrice;
  const qty = Number(item.stock) || 0;
  const reorderLevel = Number(item.reorderLevel) || 5;

  const totalCost = costPrice * qty;
  const totalRetail = sellingPrice * qty;
  const totalProfit = unitProfit * qty;

  const isOutOfStock = item.type === 'Hardware' && qty === 0;
  const isLowStock = item.type === 'Hardware' && qty > 0 && qty <= reorderLevel;
  const isService = item.type === 'Service' || item.type === 'Software';

  return (
    <tr>
      <td>
        <div className="flex items-center gap-3">
          <div style={{ padding: '8px', background: 'var(--subtle-bg)', borderRadius: '10px' }}>
            {getTypeIcon(item.type)}
          </div>
          <div>
            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{item.name}</span>
            {item.sku && (
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                SKU: {item.sku}
              </div>
            )}
          </div>
        </div>
      </td>
      <td>
        <span className={`badge ${
          item.type === 'Hardware' ? 'badge-warning' : 
          item.type === 'Software' ? 'badge-primary' : 'badge-success'
        }`}>
          {item.type}
        </span>
      </td>
      <td>
        <span className={`badge ${
          (item.billingCycle === 'One-Time' || item.billingCycle === 'One-Time / Perpetual' || (!item.billingCycle && item.type === 'Hardware'))
            ? 'badge-warning'
            : 'badge-primary'
        }`} style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <Clock size={11} />
          {(item.billingCycle === 'One-Time' || item.billingCycle === 'One-Time / Perpetual' || (!item.billingCycle && item.type === 'Hardware'))
            ? 'One-Time Fee'
            : (item.billingCycle === 'Monthly' ? 'Monthly Fee' : 'Annual Fee')}
        </span>
      </td>
      <td style={{ fontWeight: 600, color: 'var(--warning)' }}>LKR {costPrice.toLocaleString()}</td>
      <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
        {item.type === 'Service' && sellingPrice === 0 ? (
          <span style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', fontWeight: 600, background: 'var(--subtle-bg)', padding: '2px 8px', borderRadius: '4px' }}>Variable Rate</span>
        ) : (
          `LKR ${sellingPrice.toLocaleString()}`
        )}
      </td>
      <td style={{ fontWeight: 800, color: unitProfit >= 0 ? 'var(--success)' : 'var(--danger)' }}>
        {item.type === 'Service' && sellingPrice === 0 ? '-' : `LKR ${unitProfit.toLocaleString()}`}
      </td>
      <td style={{ fontWeight: 800 }}>
        {salesData.unitsSold > 0 ? (
          <div>
            <div style={{ color: 'var(--accent-primary)', fontSize: '0.9rem' }}>{salesData.unitsSold} Units</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--success)', fontWeight: 700 }}>LKR {salesData.salesRevenue.toLocaleString()}</div>
          </div>
        ) : (
          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>0 Sold</span>
        )}
      </td>
      <td>
        {isService ? (
          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>N/A (Virtual)</span>
        ) : (
          <div className="flex items-center gap-2">
            <button 
              className="btn-icon" 
              style={{ width: '26px', height: '26px', borderRadius: '6px', background: 'var(--subtle-bg)', fontSize: '1.1rem', cursor: 'pointer', border: '1px solid var(--panel-border)', color: 'var(--text-primary)' }}
              onClick={() => onUpdateStock(item.id, qty - 1)}
            >-</button>
            <input 
              type="number" 
              className="form-input" 
              style={{ width: '60px', height: '30px', textAlign: 'center', fontWeight: 800, fontSize: '0.88rem', padding: 0 }}
              value={qty}
              onChange={(e) => onUpdateStock(item.id, e.target.value)}
            />
            <button 
              className="btn-icon" 
              style={{ width: '26px', height: '26px', borderRadius: '6px', background: 'var(--subtle-bg)', fontSize: '1.1rem', cursor: 'pointer', border: '1px solid var(--panel-border)', color: 'var(--text-primary)' }}
              onClick={() => onUpdateStock(item.id, qty + 1)}
            >+</button>
            
            {isOutOfStock && (
              <span className="badge badge-danger" style={{ fontSize: '0.62rem', marginLeft: '6px' }}>
                <AlertTriangle size={10} /> OUT OF STOCK
              </span>
            )}
            {isLowStock && (
              <span className="badge badge-warning" style={{ fontSize: '0.62rem', marginLeft: '6px' }}>
                LOW STOCK (≤{reorderLevel})
              </span>
            )}
          </div>
        )}
      </td>
      <td style={{ fontWeight: 700, color: 'var(--warning)' }}>
        {isService ? '-' : `LKR ${totalCost.toLocaleString()}`}
      </td>
      <td style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
        {isService ? '-' : `LKR ${totalRetail.toLocaleString()}`}
      </td>
      <td style={{ fontWeight: 800, color: 'var(--success)' }}>
        {isService ? '-' : `LKR ${totalProfit.toLocaleString()}`}
      </td>
      <td style={{ textAlign: 'right' }}>
        {isService ? (
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Virtual</span>
        ) : (
          <button className="btn btn-secondary btn-sm" onClick={() => onUpdateStock(item.id, qty)}>Save</button>
        )}
      </td>
    </tr>
  );
};

const EmptyState = ({ message }) => (
  <div className="glass-panel col-span-full flex flex-col items-center justify-center" style={{ padding: '80px 0', textAlign: 'center' }}>
    <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'var(--subtle-bg)', display: 'flex', alignItems: 'center', marginBottom: '24px', justifyContent: 'center' }}>
      <Search size={32} style={{ color: 'var(--text-muted)', opacity: 0.5 }} />
    </div>
    <h3 className="h2" style={{ fontSize: '1.2rem', marginBottom: '8px' }}>No Items Found</h3>
    <p className="text-secondary" style={{ fontSize: '0.95rem' }}>{message}</p>
  </div>
);

const InventoryModal = ({ onClose, onSave, initialData }) => {
  const [formData, setFormData] = useState(initialData || { 
    name: '', 
    type: 'Software', 
    billingCycle: 'Annual',
    price: 0, 
    costPrice: 0,
    reorderLevel: 5,
    stock: 0, 
    desc: '' 
  });

  const isServiceOrSoftware = formData.type === 'Service' || formData.type === 'Software';
  const sellingPrice = Number(formData.price) || 0;
  const costPrice = Number(formData.costPrice) || 0;
  const calculatedMargin = sellingPrice - costPrice;
  const calculatedMarginPct = sellingPrice > 0 ? Math.round((calculatedMargin / sellingPrice) * 100) : 0;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="modal-backdrop app-modal-backdrop" style={{ zIndex: 999999 }} onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: '580px' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
           <h2 className="h2" style={{ margin: 0, fontSize: '1.25rem' }}>{initialData ? 'Update Specifications' : 'Register Product Item'}</h2>
           <button className="btn btn-secondary" style={{ padding: '8px' }} onClick={onClose}><X size={18} /></button>
        </div>

        <form onSubmit={(e) => { 
          e.preventDefault(); 
          onSave({
            ...formData,
            billingCycle: formData.billingCycle || (formData.type === 'Hardware' ? 'One-Time / Perpetual' : 'Annual'),
            costPrice: isServiceOrSoftware ? (Number(formData.costPrice) || 0) : (Number(formData.costPrice) || 0),
            stock: isServiceOrSoftware ? 0 : Number(formData.stock || 0),
            reorderLevel: isServiceOrSoftware ? 0 : Number(formData.reorderLevel || 0),
            price: Number(formData.price) || 0
          }); 
          onClose(); 
        }} className="modal-body">
          <div className="form-group mb-4">
            <label className="form-label">Product Commercial Name</label>
            <input required type="text" className="form-input" style={{ height: '42px' }} placeholder="e.g. Enterprise Cloud ERP License / Hardware Gateway" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
          </div>

          <div className="form-group mb-4">
            <label className="form-label">Classification Category</label>
            <CustomSelect 
              value={formData.type} 
              onChange={val => {
                const defaultCycle = val === 'Hardware' ? 'One-Time / Perpetual' : 'Annual';
                setFormData(prev => ({
                  ...prev,
                  type: val,
                  billingCycle: prev.billingCycle && prev.billingCycle !== 'One-Time / Perpetual' && prev.billingCycle !== 'Annual' 
                    ? prev.billingCycle 
                    : defaultCycle
                }));
              }}
              options={[
                { value: 'Software', label: 'Software Solution' },
                { value: 'Service', label: 'Professional Service / Support' },
                { value: 'Hardware', label: 'Hardware / Terminal' }
              ]}
              style={{ width: '100%', height: '42px' }}
            />
          </div>

          {/* Billing / Renewal Cycle Selector */}
          <div className="form-group mb-4">
            <label className="form-label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>Billing / Renewal Frequency *</span>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {formData.type === 'Software' || formData.type === 'Service' ? 'Recurring SaaS / SLA Cycle' : 'Sales Model'}
              </span>
            </label>
            <CustomSelect 
              value={formData.billingCycle || (formData.type === 'Hardware' ? 'One-Time / Perpetual' : 'Annual')} 
              onChange={val => setFormData({ ...formData, billingCycle: val })}
              options={[
                { value: 'Annual', label: 'Annual (Yearly Renewal / Support)' },
                { value: 'Monthly', label: 'Monthly (Monthly Recurring / SaaS)' },
                { value: 'Quarterly', label: 'Quarterly (Every 3 Months)' },
                { value: 'Bi-Annual', label: 'Bi-Annual (Every 6 Months)' },
                { value: 'One-Time / Perpetual', label: 'One-Time / Perpetual (Lifetime License / Outright Purchase)' }
              ]}
              style={{ width: '100%', height: '42px' }}
            />
          </div>

          {/* Pricing & Cost Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div className="form-group mb-0">
              <label className="form-label" style={{ justifyContent: 'flex-start', whiteSpace: 'nowrap' }}>
                <span>Cost Price (LKR)</span>
                {isServiceOrSoftware ? (
                  <span style={{ fontSize: '0.7rem', fontWeight: 500, color: 'var(--text-muted)', textTransform: 'none', letterSpacing: 0 }}>
                    (Optional)
                  </span>
                ) : (
                  <span style={{ color: 'var(--danger)' }}>*</span>
                )}
              </label>
              <input 
                required={!isServiceOrSoftware} 
                type="number" 
                min="0"
                step="any"
                className="form-input" 
                style={{ height: '42px' }} 
                placeholder={isServiceOrSoftware ? "0 (Intangible / In-house)" : "Unit acquisition cost"} 
                value={formData.costPrice !== undefined && formData.costPrice !== null ? formData.costPrice : ''} 
                onChange={e => setFormData({...formData, costPrice: e.target.value === '' ? '' : Number(e.target.value)})} 
              />
            </div>
            <div className="form-group mb-0">
              <label className="form-label" style={{ justifyContent: 'flex-start', whiteSpace: 'nowrap' }}>
                <span>Selling Price (LKR)</span>
                {formData.type === 'Service' ? (
                  <span style={{ fontSize: '0.7rem', fontWeight: 500, color: 'var(--text-muted)', textTransform: 'none', letterSpacing: 0 }}>
                    (Optional)
                  </span>
                ) : (
                  <span style={{ color: 'var(--danger)' }}>*</span>
                )}
              </label>
              <input 
                required={formData.type !== 'Service'} 
                type="number" 
                min="0" 
                step="any" 
                className="form-input" 
                style={{ height: '42px' }} 
                placeholder={formData.type === 'Service' ? "0 (Variable / Custom Rate)" : "Unit selling price"} 
                value={formData.price !== undefined && formData.price !== null ? formData.price : ''} 
                onChange={e => setFormData({...formData, price: e.target.value === '' ? '' : Number(e.target.value)})} 
              />
            </div>
          </div>

          {/* Calculated Margin Live Indicator */}
          <div style={{ background: 'var(--subtle-bg)', padding: '12px 16px', borderRadius: '10px', marginBottom: '20px', border: '1px solid var(--subtle-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Calculated Unit Profit Margin:</span>
            <span style={{ fontSize: '0.9rem', fontWeight: 800, color: (formData.type === 'Service' && sellingPrice === 0) ? 'var(--accent-primary)' : calculatedMargin >= 0 ? 'var(--success)' : 'var(--danger)' }}>
              {formData.type === 'Service' && sellingPrice === 0 
                ? 'Variable Rate (Calculated per job/distance)' 
                : `LKR ${calculatedMargin.toLocaleString()} (${calculatedMarginPct}%)`}
            </span>
          </div>

          {/* Stock & Reorder Level Grid (Hardware / Physical Stock Only) */}
          {isServiceOrSoftware ? (
            <div style={{
              padding: '12px 16px',
              borderRadius: '10px',
              marginBottom: '16px',
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.25)',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px'
            }}>
              <span>
                <strong style={{ color: 'var(--accent-primary)' }}>Virtual / Non-Stockable Item:</strong>{' '}
                {formData.type === 'Software' ? 'Software solutions' : 'Services'} do not track physical stock or low-stock alerts.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div className="form-group mb-0">
                <label className="form-label">Initial Stock Quantity</label>
                <input 
                  type="number" 
                  className="form-input" 
                  style={{ height: '42px' }} 
                  value={formData.stock || 0} 
                  onChange={e => setFormData({...formData, stock: Number(e.target.value)})} 
                />
              </div>
              <div className="form-group mb-0">
                <label className="form-label">Low Stock Alert Level</label>
                <input 
                  type="number" 
                  className="form-input" 
                  style={{ height: '42px' }} 
                  value={formData.reorderLevel || 5} 
                  onChange={e => setFormData({...formData, reorderLevel: Number(e.target.value)})} 
                />
              </div>
            </div>
          )}

          <div className="form-group mb-6">
            <label className="form-label">Product Description</label>
            <textarea 
              className="form-input" 
              style={{ minHeight: '90px', resize: 'vertical', padding: '12px' }}
              placeholder="Specify product details or warranty info..."
              value={formData.desc || ''} 
              onChange={e => setFormData({...formData, desc: e.target.value})} 
            />
          </div>

          <div className="flex justify-end gap-3 pt-4" style={{ borderTop: '1px solid var(--panel-border)' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Product</button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default Inventory;

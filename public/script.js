const { useEffect, useState } = React;
const formatPrice = (p) => `PKR ${Number(p || 0).toLocaleString()}`;
const emptyPart = { name:'', part_no:'', category_id:'', price:'', stock:'', fit_type:'Direct Fit', description:'', image_url:'', brand_ids:[] };

function getImageUrl(value){
  const raw = String(value || '').trim();
  if(!raw) return '';
  // If admin pasted a Windows file path like C:\fakepath\battery.jpg,
  // use only the file name and load it from public/images/.
  if(raw.includes('\\') || raw.match(/^[A-Za-z]:/)){
    const fileName = raw.split('\\').pop();
    return fileName ? `images/${fileName}` : '';
  }
  // Allow normal web URLs.
  if(/^https?:\/\//i.test(raw)) return raw;
  // public/images/x.jpg should be saved as images/x.jpg for browser access.
  return raw.replace(/^\/?public\//i,'').replace(/^\/+/, '');
}
function PartImage({part, className=''}){
  const [broken,setBroken]=useState(false);
  const src = getImageUrl(part?.image_url);
  if(!src || broken) return <div className={`image-fallback ${className}`}>⚙️</div>;
  return <img className={className} src={src} alt={part?.name || 'Part image'} onError={()=>setBroken(true)}/>;
}


function App(){
  const [page,setPage]=useState('shop');
  const [parts,setParts]=useState([]);
  const [cart,setCart]=useState(()=>JSON.parse(localStorage.getItem('autofitCart')||'[]'));
  const [receipt,setReceipt]=useState(null);
  const [orders,setOrders]=useState([]);
  const [customers,setCustomers]=useState([]);
  const [meta,setMeta]=useState({brands:[],categories:[]});
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');

  async function loadParts(){ const res=await fetch('/api/parts'); setParts(await res.json()); }
  async function loadMeta(){ const res=await fetch('/api/meta'); setMeta(await res.json()); }
  async function loadAdmin(){
    const [o,c]=await Promise.all([fetch('/api/orders'),fetch('/api/customers')]);
    setOrders(await o.json()); setCustomers(await c.json());
  }
  async function refreshAll(){ await Promise.all([loadParts(), loadMeta(), loadAdmin()]); }
  useEffect(()=>{loadParts();loadMeta();},[]);
  useEffect(()=>{localStorage.setItem('autofitCart',JSON.stringify(cart));},[cart]);
  useEffect(()=>{if(page==='admin') loadAdmin();},[page]);

  function addToCart(part){
    setCart(old=>{
      const found=old.find(i=>i.partId===part.id);
      if(found) return old.map(i=>i.partId===part.id?{...i,quantity:Math.min(i.quantity+1,part.stock)}:i);
      return [...old,{partId:part.id,quantity:1}];
    });
  }
  function changeQty(partId,delta){
    const part=parts.find(p=>p.id===partId);
    setCart(old=>old.map(i=>i.partId===partId?{...i,quantity:Math.max(1,Math.min((part?.stock||1),i.quantity+delta))}:i));
  }
  function removeItem(partId){setCart(old=>old.filter(i=>i.partId!==partId));}
  async function checkout(customer,paymentMethod){
    setError(''); setLoading(true);
    try{
      const res=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customer,paymentMethod,items:cart})});
      const data=await res.json();
      if(!res.ok) throw new Error(data.error||'Checkout failed');
      setReceipt(data); setCart([]); await loadParts(); setPage('receipt');
    }catch(e){setError(e.message)} finally{setLoading(false)}
  }

  return <>
    <nav className="navbar">
      <div className="nav-logo" onClick={()=>setPage('shop')}><div className="nav-logo-mark">⚡</div><span className="nav-logo-text">Auto<span>Fit</span></span></div>
      <div className="nav-links">
        <button className={`nav-pill ${page==='shop'?'active':''}`} onClick={()=>setPage('shop')}>Shop</button>
        <button className={`nav-pill ${page==='admin'?'active':''}`} onClick={()=>setPage('admin')}>Admin Panel</button>
        {receipt && <button className={`nav-pill ${page==='receipt'?'active':''}`} onClick={()=>setPage('receipt')}>Receipt</button>}
      </div>
      <button className="cart-button secondary" onClick={()=>setPage('shop')}>Cart: {cart.reduce((s,i)=>s+i.quantity,0)}</button>
    </nav>
    <main className="main page-wrap">
      {page==='shop' && <Shop parts={parts} cart={cart} addToCart={addToCart} changeQty={changeQty} removeItem={removeItem} checkout={checkout} loading={loading} error={error}/>} 
      {page==='receipt' && receipt && <Receipt receipt={receipt}/>} 
      {page==='admin' && <Admin parts={parts} orders={orders} customers={customers} meta={meta} refreshAll={refreshAll}/>} 
    </main>
    <Footer />
  </>;
}

function Shop({parts,cart,addToCart,changeQty,removeItem,checkout,loading,error}){
  const [q,setQ]=useState('');
  const [customer,setCustomer]=useState({name:'',phone:'',email:'',address:''});
  const [paymentMethod,setPaymentMethod]=useState('Cash');
  const filtered=parts.filter(p=>(p.name+p.part_no+p.category+p.brands).toLowerCase().includes(q.toLowerCase()));
  const cartLines=cart.map(i=>({...i,part:parts.find(p=>p.id===i.partId)})).filter(i=>i.part);
  const subtotal=cartLines.reduce((s,i)=>s+i.part.price*i.quantity,0);
  const tax=Math.round(subtotal*0.05), total=subtotal+tax;
  return <>
    <div style={{marginBottom:26}}><div className="section-label">// Node.js + SQLite Store</div><h1 className="section-title">Buy Car <span style={{color:'var(--amber)'}}>Parts</span></h1><p className="section-sub">Products, customers, orders and receipts are saved in the database.</p></div>
    <div className="shop-layout">
      <section>
        <input className="search-input" placeholder="Search parts, category, brand..." value={q} onChange={e=>setQ(e.target.value)} style={{width:'100%',marginBottom:18}} />
        <div className="parts-store-grid">{filtered.map(part=><div className="store-card" key={part.id}>
          <div className="store-icon"><PartImage part={part}/></div><div className="part-card-category">{part.category}</div><h3 className="part-card-name">{part.name}</h3>
          <div className="muted">Part No: {part.part_no}</div><div className="muted">Brands: {part.brands}</div><p className="muted">{part.description}</p>
          <div className="part-card-price">{formatPrice(part.price)}</div><div className="muted">Stock: {part.stock}</div>
          <button className="cart-button" disabled={part.stock<1} onClick={()=>addToCart(part)}>{part.stock<1?'Out of Stock':'Add to Cart'}</button>
        </div>)}</div>
      </section>
      <aside className="cart-panel"><h2 style={{marginTop:0}}>Cart</h2>
        {cartLines.length===0 ? <p className="muted">No items added yet.</p> : cartLines.map(i=><div className="cart-item" key={i.partId}>
          <div><b>{i.part.name}</b><div className="muted">{formatPrice(i.part.price)} each</div><div className="qty-row"><button onClick={()=>changeQty(i.partId,-1)}>-</button><span>{i.quantity}</span><button onClick={()=>changeQty(i.partId,1)}>+</button><button onClick={()=>removeItem(i.partId)} style={{width:'auto',padding:'0 8px'}}>Remove</button></div></div>
          <b>{formatPrice(i.part.price*i.quantity)}</b>
        </div>)}
        <div style={{marginTop:12}}><div>Subtotal: <b>{formatPrice(subtotal)}</b></div><div>Tax 5%: <b>{formatPrice(tax)}</b></div><h3>Total: {formatPrice(total)}</h3></div>
        <form className="checkout-form" onSubmit={e=>{e.preventDefault(); checkout(customer,paymentMethod)}}>
          <input required placeholder="Customer name" value={customer.name} onChange={e=>setCustomer({...customer,name:e.target.value})}/>
          <input required placeholder="Phone number" value={customer.phone} onChange={e=>setCustomer({...customer,phone:e.target.value})}/>
          <input placeholder="Email" value={customer.email} onChange={e=>setCustomer({...customer,email:e.target.value})}/>
          <input placeholder="Address" value={customer.address} onChange={e=>setCustomer({...customer,address:e.target.value})}/>
          <select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option>Cash</option><option>Card</option><option>Bank Transfer</option></select>
          {error && <div style={{color:'var(--red)'}}>{error}</div>}
          <button className="cart-button" disabled={loading||cartLines.length===0}>{loading?'Saving...':'Buy Now & Generate Receipt'}</button>
        </form>
      </aside>
    </div>
  </>;
}

function Receipt({receipt}){
  return <><div className="section-label">// Database Receipt</div><h1 className="section-title">Purchase <span style={{color:'var(--amber)'}}>Receipt</span></h1>
    <div className="receipt-box" id="receipt"><h2>AutoFit Spare Parts</h2><p><b>Receipt:</b> {receipt.receipt_no}<br/><b>Date:</b> {new Date(receipt.created_at).toLocaleString()}<br/><b>Customer:</b> {receipt.customer_name}<br/><b>Phone:</b> {receipt.phone}<br/><b>Payment:</b> {receipt.payment_method}</p>
      <table><thead><tr><th>Part</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>{receipt.items.map(i=><tr key={i.id}><td>{i.name}<br/><small>{i.part_no}</small></td><td>{i.quantity}</td><td>{formatPrice(i.unit_price)}</td><td>{formatPrice(i.line_total)}</td></tr>)}</tbody></table>
      <h3>Subtotal: {formatPrice(receipt.subtotal)}</h3><h3>Tax: {formatPrice(receipt.tax)}</h3><h2>Grand Total: {formatPrice(receipt.total)}</h2><p>Thank you for shopping with AutoFit.</p></div>
      <div className="receipt-actions"><button className="cart-button" onClick={()=>window.print()}>Print Receipt</button></div></>;
}

function Admin({parts,orders,customers,meta,refreshAll}){
  const [tab,setTab]=useState('parts');
  const [form,setForm]=useState(emptyPart);
  const [editing,setEditing]=useState(null);
  const [msg,setMsg]=useState('');
  const [err,setErr]=useState('');

  function startEdit(p){
    const brandNames = (p.brands || '').split(',').map(x=>x.trim()).filter(Boolean);
    const brand_ids = meta.brands.filter(b=>brandNames.includes(b.name)).map(b=>b.id);
    setEditing(p.id);
    setForm({ name:p.name, part_no:p.part_no, category_id:p.category_id, price:p.price, stock:p.stock, fit_type:p.fit_type || 'Direct Fit', description:p.description || '', image_url:p.image_url || '', brand_ids });
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function reset(){ setEditing(null); setForm(emptyPart); }
  function toggleBrand(id){
    setForm(f=>({ ...f, brand_ids: f.brand_ids.includes(id) ? f.brand_ids.filter(x=>x!==id) : [...f.brand_ids,id] }));
  }
  async function savePart(e){
    e.preventDefault(); setMsg(''); setErr('');
    try{
      const url = editing ? `/api/parts/${editing}` : '/api/parts';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
      const data = await res.json();
      if(!res.ok) throw new Error(data.error || 'Could not save part');
      setMsg(editing ? 'Part updated successfully.' : 'New part added successfully.');
      reset(); await refreshAll();
    }catch(e){ setErr(e.message); }
  }
  async function deletePart(id){
    if(!confirm('Delete this part? If it exists in orders, database will not allow delete.')) return;
    setMsg(''); setErr('');
    try{
      const res=await fetch(`/api/parts/${id}`,{method:'DELETE'}); const data=await res.json();
      if(!res.ok) throw new Error(data.error || 'Delete failed');
      setMsg('Part deleted successfully.'); await refreshAll();
    }catch(e){ setErr(e.message); }
  }

  return <>
    <div className="section-label">// Admin Dashboard</div><h1 className="section-title">Admin <span style={{color:'var(--amber)'}}>Panel</span></h1>
    <div className="admin-tabs">
      <button className={`nav-pill ${tab==='parts'?'active':''}`} onClick={()=>setTab('parts')}>Manage Parts</button>
      <button className={`nav-pill ${tab==='orders'?'active':''}`} onClick={()=>setTab('orders')}>Orders</button>
      <button className={`nav-pill ${tab==='customers'?'active':''}`} onClick={()=>setTab('customers')}>Customers</button>
    </div>

    {tab==='parts' && <>
      <div className="admin-form-card">
        <h2>{editing ? 'Update Part' : 'Add New Part'}</h2>
        <form className="admin-form" onSubmit={savePart}>
          <input required placeholder="Part name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
          <input required placeholder="Part number / SKU" value={form.part_no} onChange={e=>setForm({...form,part_no:e.target.value})}/>
          <select required value={form.category_id} onChange={e=>setForm({...form,category_id:e.target.value})}>
            <option value="">Select category</option>{meta.categories.map(c=><option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
          </select>
          <input required type="number" min="0" placeholder="Price" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/>
          <input required type="number" min="0" placeholder="Stock quantity" value={form.stock} onChange={e=>setForm({...form,stock:e.target.value})}/>
          <input placeholder="Part image path (example: images/brake-pad.jpg)" value={form.image_url} onChange={e=>setForm({...form,image_url:e.target.value})}/>
          <small className="muted"></small>
          <select value={form.fit_type} onChange={e=>setForm({...form,fit_type:e.target.value})}><option>Direct Fit</option><option>Universal Fit</option></select>
          <textarea placeholder="Description" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}></textarea>
          <div className="brand-checks">{meta.brands.map(b=><label key={b.id}><input type="checkbox" checked={form.brand_ids.includes(b.id)} onChange={()=>toggleBrand(b.id)}/> {b.name}</label>)}</div>
          {err && <div className="error-box">{err}</div>}{msg && <div className="success-box">{msg}</div>}
          <div><button className="cart-button">{editing?'Update Part':'Add Part'}</button>{editing && <button type="button" className="cart-button secondary" onClick={reset}>Cancel Edit</button>}</div>
        </form>
      </div>
      <h2>All Parts</h2>
      <table className="admin-table"><thead><tr><th>ID</th><th>Image</th><th>Part</th><th>Category</th><th>Brands</th><th>Price</th><th>Stock</th><th>Actions</th></tr></thead><tbody>{parts.map(p=><tr key={p.id}><td>{p.id}</td><td><PartImage part={p} className="admin-thumb"/></td><td><b>{p.name}</b><br/><small>{p.part_no}</small></td><td>{p.category}</td><td>{p.brands}</td><td>{formatPrice(p.price)}</td><td>{p.stock}</td><td><button className="small-btn" onClick={()=>startEdit(p)}>Edit</button><button className="small-btn danger" onClick={()=>deletePart(p.id)}>Delete</button></td></tr>)}</tbody></table>
    </>}

    {tab==='orders' && <><h2>Orders</h2><table className="admin-table"><thead><tr><th>Receipt</th><th>Customer</th><th>Phone</th><th>Total</th><th>Date</th></tr></thead><tbody>{orders.map(o=><tr key={o.id}><td>{o.receipt_no}</td><td>{o.customer_name}</td><td>{o.customer_phone}</td><td>{formatPrice(o.total)}</td><td>{new Date(o.created_at).toLocaleString()}</td></tr>)}</tbody></table></>}
    {tab==='customers' && <><h2>Customers</h2><table className="admin-table"><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Address</th></tr></thead><tbody>{customers.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.phone}</td><td>{c.email}</td><td>{c.address}</td></tr>)}</tbody></table></>}
  </>;
}
function Footer(){return <footer className="footer"><div className="footer-inner"><div className="footer-bottom"><span>© 2026 AutoFit — Full Stack Node.js Project</span><span>Express · SQL Server · React</span></div></div></footer>}
ReactDOM.createRoot(document.getElementById('root')).render(<App/>);

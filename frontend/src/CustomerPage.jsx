import React,{useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router';
import {ArrowLeft,Plus,Banknote,X} from 'lucide-react';
import {api} from './api';
import {money} from './money';

export default function CustomerPage(){
 const {id}=useParams();
 const [account,setAccount]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [type,setType]=useState('sale'),[formKey,setFormKey]=useState(0),[saving,setSaving]=useState(false),[formError,setFormError]=useState(''),[notice,setNotice]=useState('');
 const dialog=useRef(null),submitting=useRef(false),request=useRef(null);
 async function refresh(){
  setLoading(true);setError('');
  try{const result=await api(`/customers/${id}`);setAccount(result);document.title=`${result.customer.name} | Gurrai System`}
  catch(error){setError(error.message)}finally{setLoading(false)}
 }
 useEffect(()=>{setAccount(null);refresh()},[id]);
 function open(nextType){setType(nextType);setFormKey(key=>key+1);setFormError('');setNotice('');request.current=null;dialog.current.showModal()}
 async function save(event){
  event.preventDefault();if(submitting.current)return;
  const values=Object.fromEntries(new FormData(event.currentTarget));
  const body={type,amount:Number(values.amount),description:values.description};
  const signature=JSON.stringify(body);
  if(request.current?.signature!==signature)request.current={signature,id:crypto.randomUUID()};
  submitting.current=true;setSaving(true);setFormError('');
  try{
   const result=await api(`/customers/${id}/entries`,{method:'POST',body:{...body,id:request.current.id}});
   if(result.ok!==true) throw new Error('The server did not confirm this save. Retry with the same details.');
   dialog.current.close();setNotice(type==='sale'?'Sale recorded.':'Payment recorded.');await refresh();
  }catch(error){setNotice('');setFormError(`${type==='sale'?'Sale':'Payment'} save not confirmed. ${error.message} Your details are still here; retry without changing them to avoid duplicates.`)}finally{submitting.current=false;setSaving(false)}
 }
 return <main className="start-page gurrai-page"><div className="customer-account">
  <Link className="account-back" to="/gurrai"><ArrowLeft size={18}/> Customers</Link>
  <div className="page-heading"><div><div className="eyebrow">GURRAI SYSTEM / CUSTOMER ACCOUNT</div><h1>{account?.customer.name||'Customer account'}</h1>{account&&<p>{[account.customer.phone,account.customer.address].filter(Boolean).join(' · ')||'No contact details added'}</p>}</div></div>
  {notice&&<p className="account-notice" role="status">{notice}</p>}
  {error?<div className="database-status" role="alert">{error}<button className="primary" onClick={refresh}>Retry</button></div>:loading?<p className="account-notice" role="status">Loading account...</p>:account&&<>
   <div className="stats"><div><span>Total sales</span><strong>{money(account.totals.sales)}</strong></div><div><span>Total paid</span><strong>{money(account.totals.payments)}</strong></div><div><span>{account.totals.balance<0?'Customer credit':'Amount left to pay'}</span><strong>{money(Math.abs(account.totals.balance))}</strong><small>{account.totals.balance<0?'Available against future sales':account.totals.balance===0?'All settled':'Outstanding balance'}</small></div></div>
   <div className="account-actions"><button className="primary" onClick={()=>open('sale')}><Plus size={18}/> New sale</button><button className="primary" onClick={()=>open('payment')}><Banknote size={18}/> Record payment</button></div>
   <section className="table-wrap"><div className="table-title"><h2>Payments</h2></div><EntryTable entries={account.entries.filter(entry=>entry.type==='payment')} empty="No payments recorded yet."/></section>
   <section className="table-wrap"><div className="table-title"><h2>Sales</h2></div><EntryTable entries={account.entries.filter(entry=>entry.type==='sale')} empty="No sales recorded yet."/></section>
  </>}
 </div><dialog ref={dialog} className="modal customer-dialog" onCancel={event=>{if(submitting.current)event.preventDefault()}}>
  <button className="modal-close icon-button" aria-label="Close dialog" disabled={saving} onClick={()=>dialog.current.close()}><X size={20}/></button>
  <form key={formKey} onSubmit={save}><div className="eyebrow">{account?.customer.name}</div><h2>{type==='sale'?'New sale':'Record payment'}</h2><p className="muted">{type==='sale'?'This amount adds to the customer’s balance.':'This amount reduces the customer’s balance.'}</p>
   <label>Amount (PKR)<input name="amount" type="number" min="0.01" max="999999" step="0.01" required autoFocus disabled={saving}/></label>
   <label>{type==='sale'?'Sale description':'Payment note (optional)'}{type==='sale'?<textarea name="description" onInput={event=>{event.currentTarget.style.height="auto";event.currentTarget.style.height=`${event.currentTarget.scrollHeight}px`}} required placeholder="What was sold?" disabled={saving}/>:<input name="description" maxLength={300} placeholder="e.g. Cash payment" disabled={saving}/>}</label>
   {formError&&<p className="error" role="alert">{formError}</p>}<button className="primary full" disabled={saving}>{saving?'Saving...':type==='sale'?'Save sale':'Save payment'}</button>
  </form>
 </dialog>
 </main>;
}

function EntryTable({entries,empty}){
 return entries.length?<table className="account-entries"><thead><tr><th>Date</th><th>Description</th><th>Amount</th></tr></thead><tbody>{entries.map(entry=><tr key={entry.id}><td>{new Date(entry.date).toLocaleString()}</td><td>{entry.description||'Payment received'}</td><td>{money(entry.amount)}</td></tr>)}</tbody></table>:<p className="empty">{empty}</p>;
}
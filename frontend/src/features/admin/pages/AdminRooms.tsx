import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Room } from '../../../types/models';
import { Badge, ErrorBox, Loading, Success } from '../../../components/ui/common';
import { PANEL, SECTION_LABEL } from '../../../lib/ui';
import { dateLabel, day, money } from '../../../utils/format';

type RoomForm = Pick<Room, 'room_number' | 'room_type' | 'description' | 'price_per_night' | 'capacity' | 'bed_type' | 'bed_count' | 'status' | 'image_url' | 'has_wifi' | 'breakfast_included' | 'special_amenities'>;
const blank: RoomForm = { room_number: '', room_type: '', description: '', price_per_night: '0', capacity: 2, bed_type: 'Queen', bed_count: 1, status: 'available', image_url: '', has_wifi: true, breakfast_included: false, special_amenities: '' };

export function AdminRooms() {
  const query = useQuery<{ rooms: Room[] }>('/hotel/rooms?include_unavailable=true');
  const maintenanceQuery=useQuery<{incidents:Array<{id:string;room_number:string;room_type:string;issue:string;status:'open'|'in_progress';starts_on:string;ends_on:string|null}>}>('/hotel/maintenance');
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<RoomForm>(blank);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [maintenanceRoom,setMaintenanceRoom]=useState('');
  const [maintenanceIssue,setMaintenanceIssue]=useState('');
  const [maintenanceStart,setMaintenanceStart]=useState(day());
  const [maintenanceEnd,setMaintenanceEnd]=useState('');
  const rooms = query.data?.rooms ?? [];

  function edit(room: Room) {
    setSelected(room.id);
    setForm({ room_number: room.room_number, room_type: room.room_type, description: room.description, price_per_night: room.price_per_night, capacity: room.capacity, bed_type: room.bed_type, bed_count: room.bed_count, status: room.status, image_url: room.image_url, has_wifi: room.has_wifi, breakfast_included: room.breakfast_included, special_amenities: room.special_amenities });
    setError('');
  }
  function reset() { setSelected(null); setForm(blank); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const payload = { ...form, price_per_night: Number(form.price_per_night), capacity: Number(form.capacity), bed_count: Number(form.bed_count), images: rooms.find((room) => room.id === selected)?.images.map((image) => image.image_url) ?? [] };
    try {
      await api(`/hotel/rooms${selected ? `/${selected}` : ''}`, send(selected ? 'PATCH' : 'POST', payload));
      setMessage(selected ? 'Room and its shared category details updated.' : 'Room created.'); reset(); query.reload();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(room: Room) {
    if (!window.confirm(`Permanently delete unused room ${room.room_number}? Rooms with reservation history must be archived by setting them inactive.`)) return;
    setError(''); setMessage('');
    try { await api(`/hotel/rooms/${room.id}`, send('DELETE')); setMessage(`Room ${room.room_number} deleted.`); query.reload(); }
    catch (cause) { setError((cause as Error).message); }
  }
  const update = <K extends keyof RoomForm>(key: K, value: RoomForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  async function maintenance(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError('');setMessage('');try{await api(`/hotel/rooms/${maintenanceRoom}/maintenance`,send('POST',{issue:maintenanceIssue.trim(),starts_on:maintenanceStart,ends_on:maintenanceEnd||undefined}));setMessage('Maintenance period recorded. The room is blocked for the selected dates.');setMaintenanceIssue('');setMaintenanceRoom('');setMaintenanceEnd('');maintenanceQuery.reload();query.reload();}catch(cause){setError((cause as Error).message);}finally{setBusy(false);}}
  async function updateMaintenance(id:string,status:'in_progress'|'resolved'){try{await api(`/hotel/maintenance/${id}`,send('PATCH',{status}));setMessage(status==='resolved'?'Maintenance marked resolved. Housekeeping must clean and inspect the room before it is sold again.':'Maintenance work started.');maintenanceQuery.reload();query.reload();}catch(cause){setError((cause as Error).message);}}

  return <div className="space-y-6">
    <header><p className={SECTION_LABEL}>Inventory</p><h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">Room management</h1><p className="m-0 max-w-[560px] text-sm text-muted">Room rates and guest-facing details are shared by every physical room in a category. Existing reservations keep their original rate.</p></header>
    <ErrorBox message={query.error || error} /><Success message={message} />
    <form className={`${PANEL} grid gap-4 p-5 md:grid-cols-2`} onSubmit={save}>
      <div className="md:col-span-2"><h2 className="m-0 text-lg font-semibold text-navy">{selected ? `Edit room ${form.room_number}` : 'Add a room'}</h2></div>
      {([['room_number','Room number'],['room_type','Room type'],['bed_type','Bed type'],['price_per_night','Nightly rate (PHP)'],['capacity','Guest capacity'],['bed_count','Number of beds'],['image_url','Primary image URL'],['special_amenities','Amenities']] as const).map(([key,label]) => <label key={key} className="flex flex-col gap-1.5 text-xs font-semibold text-navy">{label}<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" value={String(form[key])} type={key === 'price_per_night' ? 'number' : key === 'capacity' || key === 'bed_count' ? 'number' : 'text'} min={key === 'price_per_night' ? '0.01' : '1'} step={key === 'price_per_night' ? '0.01' : '1'} required={key !== 'special_amenities' && key !== 'image_url'} onChange={(e) => update(key, e.target.value as RoomForm[typeof key])} /></label>)}
      <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy md:col-span-2">Description<textarea className="min-h-20 rounded-lg border border-border bg-white px-3 py-2 text-sm font-normal" value={form.description} onChange={(e) => update('description', e.target.value)} /></label>
      <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">Room status<select className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" value={form.status} onChange={(e) => update('status', e.target.value)}><option value="available">Available</option><option value="needs_preparation">Needs preparation</option><option value="maintenance">Maintenance</option><option value="inactive">Inactive / archived</option></select></label>
      <div className="flex flex-wrap items-center gap-5"><label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={form.has_wifi} onChange={(e) => update('has_wifi', e.target.checked)} />Wi-Fi</label><label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={form.breakfast_included} onChange={(e) => update('breakfast_included', e.target.checked)} />Breakfast included</label></div>
      <div className="flex gap-2 md:col-span-2"><Button disabled={busy}>{busy ? 'Saving…' : selected ? 'Save changes' : 'Create room'}</Button>{selected && <Button type="button" size="sm" variant="outline" onClick={reset}>Cancel edit</Button>}</div>
    </form>
    <section id="maintenance-block" className={`${PANEL} p-5`}><h2 className="mb-2 text-lg font-semibold text-navy">Block a room for maintenance</h2><p className="mb-4 text-sm text-muted">Dates use Manila time. Leave the end date empty for an open-ended closure. Existing stays must be reassigned first.</p><form className="grid gap-3 md:grid-cols-4" onSubmit={maintenance}>
      <label className="booking-field">Room<select required value={maintenanceRoom} onChange={e=>setMaintenanceRoom(e.target.value)}><option value="">Choose a room</option>{rooms.map(room=><option key={room.id} value={room.id}>{room.room_number} · {room.room_type}</option>)}</select></label>
      <label className="booking-field">Start date<input required type="date" min={day()} value={maintenanceStart} onChange={e=>setMaintenanceStart(e.target.value)}/></label>
      <label className="booking-field">End date, exclusive<input type="date" min={maintenanceStart} value={maintenanceEnd} onChange={e=>setMaintenanceEnd(e.target.value)}/></label>
      <label className="booking-field md:col-span-4">Issue<textarea required minLength={3} maxLength={1000} value={maintenanceIssue} onChange={e=>setMaintenanceIssue(e.target.value)}/></label>
      <Button disabled={busy || !maintenanceRoom}>Record maintenance</Button></form></section>
    <section className={`${PANEL} overflow-x-auto`}><div className="border-b border-border-soft px-5 py-4"><h2 className="m-0 text-lg font-semibold text-navy">Rooms ({rooms.length})</h2></div>{query.loading && !query.data ? <div className="p-5"><Loading /></div> : <table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-surface text-xs text-muted"><tr>{['Room','Type','Nightly rate','Capacity','Status','Actions'].map((item)=><th key={item} className="px-4 py-3">{item}</th>)}</tr></thead><tbody>{rooms.map((room)=><tr key={room.id} className="border-t border-border-soft"><td className="px-4 py-3 font-semibold text-navy">{room.room_number}</td><td className="px-4 py-3">{room.room_type}</td><td className="px-4 py-3">{money(room.price_per_night)}</td><td className="px-4 py-3">{room.capacity}</td><td className="px-4 py-3"><Badge status={room.front_desk_status ?? room.status} /></td><td className="px-4 py-3"><div className="flex gap-2"><Button size="sm" variant="outline" onClick={()=>edit(room)}>Edit</Button><Button size="sm" variant="outline" onClick={()=>{setMaintenanceRoom(room.id);document.getElementById('maintenance-block')?.scrollIntoView({behavior:'smooth'});}}>Block dates</Button><Button size="sm" variant="destructive" onClick={()=>void remove(room)}>Delete</Button></div></td></tr>)}</tbody></table>}</section>
    <section className={`${PANEL} overflow-x-auto`}><div className="border-b border-border-soft px-5 py-4"><h2 className="m-0 text-lg font-semibold text-navy">Open maintenance ({maintenanceQuery.data?.incidents.length??0})</h2></div><ErrorBox message={maintenanceQuery.error}/>{maintenanceQuery.data?.incidents.length?<table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-surface text-xs text-muted"><tr>{['Room','Period','Issue','Status','Actions'].map((item)=><th key={item} className="px-4 py-3">{item}</th>)}</tr></thead><tbody>{maintenanceQuery.data.incidents.map((incident)=><tr key={incident.id} className="border-t border-border-soft"><td className="px-4 py-3 font-semibold">{incident.room_number} · {incident.room_type}</td><td className="px-4 py-3">{dateLabel(incident.starts_on)}–{incident.ends_on?dateLabel(incident.ends_on):'until resolved'}</td><td className="px-4 py-3">{incident.issue}</td><td className="px-4 py-3"><Badge status={incident.status}/></td><td className="px-4 py-3"><div className="flex gap-2">{incident.status==='open'&&<Button size="sm" variant="outline" onClick={()=>void updateMaintenance(incident.id,'in_progress')}>Start work</Button>}<Button size="sm" onClick={()=>void updateMaintenance(incident.id,'resolved')}>Resolve</Button></div></td></tr>)}</tbody></table>:<p className="p-5 text-sm text-muted">No open maintenance work.</p>}</section>
  </div>;
}

import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Room, ScheduledRoomChange, ScheduledRoomValues } from '../../../types/models';
import { Badge, ErrorBox, Loading, Modal } from '../../../components/ui/common';
import { notify } from '../../../lib/toast';
import { PANEL, SECTION_LABEL } from '../../../lib/ui';
import { dateLabel, day, label, money } from '../../../utils/format';

type RoomForm = Pick<Room, 'room_number' | 'room_type' | 'description' | 'price_per_night' | 'capacity' | 'bed_type' | 'bed_count' | 'status' | 'image_url' | 'has_wifi' | 'breakfast_included' | 'special_amenities'>;
const blank: RoomForm = { room_number: '', room_type: '', description: '', price_per_night: '0', capacity: 2, bed_type: 'Queen', bed_count: 1, status: 'available', image_url: '', has_wifi: true, breakfast_included: false, special_amenities: '' };
// Fields a scheduled update can change. Rate, capacity, and amenities are shared by the room's category.
const SCHEDULABLE = new Set<keyof RoomForm>(['price_per_night', 'capacity', 'special_amenities', 'has_wifi', 'breakfast_included', 'status']);
const FIELD_LABELS: Record<string, string> = { price_per_night: 'Nightly rate', capacity: 'Capacity', special_amenities: 'Amenities', has_wifi: 'Wi-Fi', breakfast_included: 'Breakfast', status: 'Status' };
function showValue(key: string, value: unknown) {
  if (value === undefined || value === null) return '—';
  if (key === 'price_per_night') return money(Number(value));
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (key === 'status') return label(String(value));
  if (key === 'special_amenities') return String(value) || 'None';
  return String(value);
}

export function AdminRooms() {
  const query = useQuery<{ rooms: Room[] }>('/hotel/rooms?include_unavailable=true');
  const maintenanceQuery=useQuery<{incidents:Array<{id:string;room_number:string;room_type:string;issue:string;status:'open'|'in_progress';starts_on:string;ends_on:string|null}>}>('/hotel/maintenance');
  const schedulesQuery = useQuery<{ changes: ScheduledRoomChange[] }>('/hotel/scheduled-changes');
  const [selected, setSelected] = useState<string | null>(null);
  const [when, setWhen] = useState<'now' | 'schedule'>('now');
  const [effectiveDate, setEffectiveDate] = useState(day(1));
  const [editingChange, setEditingChange] = useState<ScheduledRoomChange | null>(null);
  const [form, setForm] = useState<RoomForm>(blank);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [roomDialog, setRoomDialog] = useState(false);
  const [maintenanceDialog, setMaintenanceDialog] = useState(false);
  const [search, setSearch] = useState('');
  const [maintenanceRoom,setMaintenanceRoom]=useState('');
  const [maintenanceIssue,setMaintenanceIssue]=useState('');
  const [maintenanceStart,setMaintenanceStart]=useState(day());
  const [maintenanceEnd,setMaintenanceEnd]=useState('');
  const rooms = query.data?.rooms ?? [];
  const schedules = schedulesQuery.data?.changes ?? [];
  const pendingSchedules = schedules.filter((change) => change.status === 'pending');
  const { reload: reloadRooms } = query;
  const { reload: reloadSchedules } = schedulesQuery;
  // Socket.IO: a scheduled update was added, edited, cancelled, or applied (also room availability changes).
  useEffect(() => {
    const refresh = () => { reloadRooms(); reloadSchedules(); };
    window.addEventListener('hotel-availability-updated', refresh);
    return () => window.removeEventListener('hotel-availability-updated', refresh);
  }, [reloadRooms, reloadSchedules]);
  // Pending updates that touch a room: its own, plus category-wide ones from rooms of the same type.
  const updatesFor = (room: Room) => pendingSchedules.filter((change) => change.room_id === room.id
    || (change.room_type_id === room.room_type_id && Object.keys(change.changes).some((key) => key !== 'status')));
  const visibleRooms = rooms.filter((room) => `${room.room_number} ${room.room_type} ${room.status}`.toLowerCase().includes(search.trim().toLowerCase()));

  function addRoom() { setSelected(null); setForm(blank); setError(''); setWhen('now'); setEditingChange(null); setRoomDialog(true); }

  function edit(room: Room) {
    setSelected(room.id);
    setForm({ room_number: room.room_number, room_type: room.room_type, description: room.description, price_per_night: room.price_per_night, capacity: room.capacity, bed_type: room.bed_type, bed_count: room.bed_count, status: room.status, image_url: room.image_url, has_wifi: room.has_wifi, breakfast_included: room.breakfast_included, special_amenities: room.special_amenities });
    setError('');
    setWhen('now');
    setEffectiveDate(day(1));
    setEditingChange(null);
    setRoomDialog(true);
  }
  function editSchedule(change: ScheduledRoomChange) {
    const room = rooms.find((item) => item.id === change.room_id);
    if (!room) return;
    edit(room);
    setForm((current) => ({ ...current, ...change.changes, price_per_night: change.changes.price_per_night !== undefined ? String(change.changes.price_per_night) : current.price_per_night }));
    setWhen('schedule');
    setEffectiveDate(change.effective_date);
    setEditingChange(change);
  }
  async function cancelSchedule(change: ScheduledRoomChange) {
    const verb = change.status === 'failed' ? 'Dismiss' : 'Cancel';
    if (!window.confirm(`${verb} the update to room ${change.room_number} scheduled for ${dateLabel(change.effective_date)}?`)) return;
    try {
      await api(`/hotel/scheduled-changes/${change.id}`, send('DELETE'));
      notify.success(change.status === 'failed' ? 'Failed update dismissed.' : 'Scheduled update cancelled.');
      schedulesQuery.reload();
    } catch (cause) { notify.error((cause as Error).message); }
  }
  /** Only the schedulable fields that differ from the room today. */
  function scheduledValues(room: Room): ScheduledRoomValues | string {
    const changes: ScheduledRoomValues = {};
    if (Number(form.price_per_night) !== Number(room.price_per_night)) changes.price_per_night = Number(form.price_per_night);
    if (Number(form.capacity) !== Number(room.capacity)) changes.capacity = Number(form.capacity);
    if (form.special_amenities.trim() !== room.special_amenities) changes.special_amenities = form.special_amenities.trim();
    if (form.has_wifi !== room.has_wifi) changes.has_wifi = form.has_wifi;
    if (form.breakfast_included !== room.breakfast_included) changes.breakfast_included = form.breakfast_included;
    if (form.status !== room.status) {
      if (form.status === 'needs_preparation') return 'Housekeeping sets "Needs preparation". Schedule Available, Maintenance, or Inactive instead.';
      changes.status = form.status as ScheduledRoomValues['status'];
    }
    return Object.keys(changes).length ? changes : 'Change the nightly rate, capacity, amenities, or room status to schedule an update.';
  }
  function reset() { setRoomDialog(false); setSelected(null); setForm(blank); setError(''); setWhen('now'); setEditingChange(null); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const current = rooms.find((room) => room.id === selected);
    if (current && when === 'schedule') {
      const changes = scheduledValues(current);
      if (typeof changes === 'string') { setError(changes); setBusy(false); return; }
      try {
        await api(editingChange ? `/hotel/scheduled-changes/${editingChange.id}` : `/hotel/rooms/${current.id}/scheduled-changes`,
          send(editingChange ? 'PATCH' : 'POST', { effective_date: effectiveDate, changes }));
        notify.success(`Update scheduled for ${dateLabel(effectiveDate)}. It applies automatically that day.`);
        reset(); schedulesQuery.reload();
      } catch (cause) { setError((cause as Error).message); }
      finally { setBusy(false); }
      return;
    }
    const payload = { ...form, price_per_night: Number(form.price_per_night), capacity: Number(form.capacity), bed_count: Number(form.bed_count), images: rooms.find((room) => room.id === selected)?.images.map((image) => image.image_url) ?? [] };
    try {
      await api(`/hotel/rooms${selected ? `/${selected}` : ''}`, send(selected ? 'PATCH' : 'POST', payload));
      notify.success(selected ? 'Room and its shared category details updated.' : 'Room created.'); reset(); query.reload();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(room: Room) {
    if (!window.confirm(`Permanently delete unused room ${room.room_number}? Rooms with reservation history must be archived by setting them inactive.`)) return;
    setError('');
    try { await api(`/hotel/rooms/${room.id}`, send('DELETE')); reset(); notify.success(`Room ${room.room_number} deleted.`); query.reload(); }
    catch (cause) { setError((cause as Error).message); }
  }
  const update = <K extends keyof RoomForm>(key: K, value: RoomForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  function blockDates(room?: Room) { setMaintenanceRoom(room?.id ?? ''); setMaintenanceIssue(''); setMaintenanceStart(day()); setMaintenanceEnd(''); setError(''); setMaintenanceDialog(true); }
  function closeMaintenance() { setMaintenanceDialog(false); setMaintenanceRoom(''); setMaintenanceIssue(''); setMaintenanceEnd(''); setError(''); }
  async function maintenance(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError('');try{await api(`/hotel/rooms/${maintenanceRoom}/maintenance`,send('POST',{issue:maintenanceIssue.trim(),starts_on:maintenanceStart,ends_on:maintenanceEnd||undefined}));notify.success('Maintenance period recorded. The room is blocked for the selected dates.');closeMaintenance();maintenanceQuery.reload();query.reload();}catch(cause){setError((cause as Error).message);}finally{setBusy(false);}}
  async function updateMaintenance(id:string,status:'in_progress'|'resolved'){try{await api(`/hotel/maintenance/${id}`,send('PATCH',{status}));notify.success(status==='resolved'?'Maintenance marked resolved. Housekeeping must clean and inspect the room before it is sold again.':'Maintenance work started.');maintenanceQuery.reload();query.reload();}catch(cause){notify.error((cause as Error).message);}}

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className={SECTION_LABEL}>Inventory</p><h1 className="mb-1 mt-2 text-[32px] font-semibold tracking-tight text-navy">Room management</h1><p className="m-0 max-w-[580px] text-sm text-muted">Manage physical rooms, their shared category details, and maintenance closures.</p></div>
      <Button onClick={addRoom}>Add room</Button>
    </header>
    <ErrorBox message={query.error} />
    <section className={PANEL}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-5 py-4">
        <div><h2 className="m-0 text-lg font-semibold text-navy">Rooms <span className="font-normal text-muted">({rooms.length})</span></h2><p className="mb-0 mt-1 text-sm text-muted">Edit a room or schedule a maintenance closure from its row.</p></div>
        <label className="flex flex-col gap-1 text-xs font-semibold text-navy">Find a room<input className="min-h-10 w-full min-w-[210px] rounded-lg border border-border bg-white px-3 text-sm font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Number, type, or status" /></label>
      </div>
      {query.loading && !query.data ? <div className="p-5"><Loading /></div> : visibleRooms.length ? <div className="overflow-x-auto"><table className="w-full min-w-[740px] text-left text-sm"><thead className="bg-surface text-xs text-muted"><tr>{['Room','Type','Nightly rate','Guests','Status','Actions'].map((item)=><th key={item} className="px-4 py-3 font-semibold">{item}</th>)}</tr></thead><tbody>{visibleRooms.map((room)=><tr key={room.id} className="border-t border-border-soft"><td className="px-4 py-3 font-semibold text-navy">{room.room_number}{updatesFor(room)[0] && <span className="block text-xs font-normal text-muted">Update on {dateLabel(updatesFor(room)[0].effective_date)}</span>}</td><td className="px-4 py-3">{room.room_type}</td><td className="px-4 py-3 tabular-nums">{money(room.price_per_night)}</td><td className="px-4 py-3 tabular-nums">{room.capacity}</td><td className="px-4 py-3"><Badge status={room.front_desk_status ?? room.status} /></td><td className="px-4 py-3"><div className="flex items-center gap-2 whitespace-nowrap"><Button size="sm" variant="outline" onClick={()=>edit(room)}>Edit</Button><Button size="sm" variant="outline" onClick={()=>blockDates(room)}>Block dates</Button></div></td></tr>)}</tbody></table></div> : <p className="m-0 p-5 text-sm text-muted">{search ? 'No rooms match your search.' : 'No rooms have been added yet.'}</p>}
    </section>
    <section className={PANEL}>
      <div className="border-b border-border-soft px-5 py-4"><h2 className="m-0 text-lg font-semibold text-navy">Scheduled updates <span className="font-normal text-muted">({pendingSchedules.length})</span></h2><p className="mb-0 mt-1 text-sm text-muted">Updates apply automatically on their effective date (Manila time). Bookings already made keep their price.</p></div>
      <ErrorBox message={schedulesQuery.error} />
      {schedulesQuery.loading && !schedulesQuery.data ? <div className="p-5"><Loading /></div> : schedules.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-surface text-xs text-muted"><tr>{['Room','Effective','Changes','Scheduled by','Status','Actions'].map((item)=><th key={item} className="px-4 py-3 font-semibold">{item}</th>)}</tr></thead><tbody>{schedules.map((change)=>{
        const before = change.status === 'pending' || change.status === 'failed' ? change.current_values : change.previous_values;
        return <tr key={change.id} className="border-t border-border-soft align-top"><td className="px-4 py-3 font-semibold text-navy">{change.room_number}<span className="block text-xs font-normal text-muted">{change.room_type}</span></td><td className="whitespace-nowrap px-4 py-3">{dateLabel(change.effective_date)}</td><td className="px-4 py-3"><ul className="m-0 list-none space-y-0.5 p-0">{Object.entries(change.changes).map(([key,value])=><li key={key}><span className="text-muted">{FIELD_LABELS[key] ?? key}:</span> {showValue(key, before[key])} → <span className="font-medium text-navy">{showValue(key, value)}</span>{key !== 'status' && <span className="text-xs text-muted"> (all {change.room_type})</span>}</li>)}</ul>{change.failure_reason && <p className="mb-0 mt-1 text-xs text-danger">{change.failure_reason}</p>}</td><td className="px-4 py-3">{change.scheduled_by}</td><td className="px-4 py-3"><Badge status={change.status} /></td><td className="px-4 py-3"><div className="flex gap-2 whitespace-nowrap">{change.status === 'pending' && <Button size="sm" variant="outline" onClick={()=>editSchedule(change)}>Edit</Button>}{(change.status === 'pending' || change.status === 'failed') && <Button size="sm" variant="outline" onClick={()=>void cancelSchedule(change)}>{change.status === 'failed' ? 'Dismiss' : 'Cancel'}</Button>}</div></td></tr>;
      })}</tbody></table></div> : <p className="m-0 p-5 text-sm text-muted">No scheduled updates. Choose Edit on a room, then Schedule for a later date.</p>}
    </section>
    <section className={PANEL}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-5 py-4"><div><h2 className="m-0 text-lg font-semibold text-navy">Open maintenance <span className="font-normal text-muted">({maintenanceQuery.data?.incidents.length ?? 0})</span></h2><p className="mb-0 mt-1 text-sm text-muted">Track rooms blocked for repair or inspection.</p></div><Button variant="outline" onClick={()=>blockDates()}>Block a room</Button></div>
      <ErrorBox message={maintenanceQuery.error} />
      {maintenanceQuery.loading && !maintenanceQuery.data ? <div className="p-5"><Loading /></div> : maintenanceQuery.data?.incidents.length ? <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-surface text-xs text-muted"><tr>{['Room','Period','Issue','Status','Actions'].map((item)=><th key={item} className="px-4 py-3 font-semibold">{item}</th>)}</tr></thead><tbody>{maintenanceQuery.data.incidents.map((incident)=><tr key={incident.id} className="border-t border-border-soft"><td className="px-4 py-3 font-semibold">{incident.room_number} · {incident.room_type}</td><td className="px-4 py-3">{dateLabel(incident.starts_on)} – {incident.ends_on ? dateLabel(incident.ends_on) : 'until resolved'}</td><td className="max-w-[280px] px-4 py-3">{incident.issue}</td><td className="px-4 py-3"><Badge status={incident.status}/></td><td className="px-4 py-3"><div className="flex gap-2 whitespace-nowrap">{incident.status === 'open' && <Button size="sm" variant="outline" onClick={()=>void updateMaintenance(incident.id,'in_progress')}>Start work</Button>}<Button size="sm" onClick={()=>void updateMaintenance(incident.id,'resolved')}>Resolve</Button></div></td></tr>)}</tbody></table></div> : <p className="m-0 p-5 text-sm text-muted">No open maintenance work.</p>}
    </section>
    {roomDialog && <Modal title={editingChange ? `Edit scheduled update · room ${form.room_number}` : selected ? `Edit room ${form.room_number}` : 'Add a room'} onClose={reset}>
      <ErrorBox message={error} />
      <form className="space-y-5" onSubmit={save}>
        <p className="m-0 text-sm text-muted">Room type, rate, and guest details are shared by every room in the same category. Existing reservations keep their booked rate.</p>
        {selected && <fieldset className="m-0 rounded-xl border border-border-soft px-4 pb-4 pt-2">
          <legend className="px-1 text-sm font-semibold text-navy">When should this take effect?</legend>
          <div className="flex flex-wrap gap-5">
            <label className="!flex !flex-row items-center gap-2 text-sm text-navy"><input type="radio" name="room-update-timing" checked={when === 'now'} disabled={Boolean(editingChange)} onChange={() => { setWhen('now'); setError(''); }} />Apply now</label>
            <label className="!flex !flex-row items-center gap-2 text-sm text-navy"><input type="radio" name="room-update-timing" checked={when === 'schedule'} onChange={() => { setWhen('schedule'); setError(''); }} />Schedule for a later date</label>
          </div>
          {when === 'schedule' && <div className="mt-3">
            <label className="flex max-w-[220px] flex-col gap-1.5 text-sm font-medium text-navy">Effective date<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" type="date" required min={day(1)} max={day(365)} value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} /></label>
            <p className="mb-0 mt-2 text-xs text-muted">Starts with the night of this date. You can schedule the nightly rate, capacity, amenities, and room status; the other fields stay as they are. Rate, capacity, and amenities change for every {form.room_type} room. Guests see the upcoming change on the room page, and stays are priced night by night.</p>
          </div>}
          {(() => { const room = rooms.find((item) => item.id === selected); const others = room ? updatesFor(room).filter((change) => change.id !== editingChange?.id) : []; return others.length ? <p className="mb-0 mt-3 text-xs text-muted">Already scheduled: {others.map((change) => `${dateLabel(change.effective_date)} (${Object.keys(change.changes).map((key) => FIELD_LABELS[key]?.toLowerCase() ?? key).join(', ')})`).join('; ')}.</p> : null; })()}
        </fieldset>}
        <div className="grid gap-4 sm:grid-cols-2">
          {([['room_number','Room number'],['room_type','Room type'],['price_per_night','Nightly rate (PHP)'],['capacity','Guest capacity'],['bed_type','Bed type'],['bed_count','Number of beds']] as const).map(([key,label]) => <label key={key} className="flex flex-col gap-1.5 text-sm font-medium text-navy">{label}<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" value={String(form[key])} type={key === 'price_per_night' || key === 'capacity' || key === 'bed_count' ? 'number' : 'text'} min={key === 'price_per_night' ? '0.01' : key === 'capacity' || key === 'bed_count' ? '1' : undefined} step={key === 'price_per_night' ? '0.01' : '1'} required disabled={when === 'schedule' && !SCHEDULABLE.has(key)} onChange={(e) => update(key, e.target.value as RoomForm[typeof key])} /></label>)}
        </div>
        <div className="border-t border-border-soft pt-4"><h3 className="mb-3 text-sm font-semibold text-navy">Guest-facing details</h3><div className="grid gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy">Description<textarea className="min-h-20 rounded-lg border border-border bg-white px-3 py-2 text-sm font-normal" disabled={when === 'schedule'} value={form.description} onChange={(e) => update('description', e.target.value)} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy">Primary image URL<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" disabled={when === 'schedule'} value={form.image_url} onChange={(e) => update('image_url', e.target.value)} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy">Amenities<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" value={form.special_amenities} onChange={(e) => update('special_amenities', e.target.value)} /></label>
          <div className="flex flex-wrap gap-5"><label className="!flex !flex-row items-center gap-2 text-sm text-navy"><input type="checkbox" checked={form.has_wifi} onChange={(e) => update('has_wifi', e.target.checked)} />Wi-Fi</label><label className="!flex !flex-row items-center gap-2 text-sm text-navy"><input type="checkbox" checked={form.breakfast_included} onChange={(e) => update('breakfast_included', e.target.checked)} />Breakfast included</label></div>
        </div></div>
        <div className="border-t border-border-soft pt-4"><label className="flex flex-col gap-1.5 text-sm font-medium text-navy">Room status<select className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" value={form.status} onChange={(e) => update('status', e.target.value)}><option value="available">Available</option><option value="needs_preparation" disabled={when === 'schedule'}>Needs preparation</option><option value="maintenance">Maintenance</option><option value="inactive">Inactive / archived</option></select></label><p className="mb-0 mt-2 text-xs text-muted">To keep a room with reservation history, set it to inactive instead of deleting it.</p></div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">{selected && !editingChange ? <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={()=>{const room = rooms.find((item)=>item.id===selected); if (room) void remove(room);}}>Delete room</Button> : <span />}<div className="flex gap-2"><Button type="button" variant="outline" onClick={reset}>Cancel</Button><Button disabled={busy}>{busy ? 'Saving…' : when === 'schedule' ? (editingChange ? 'Save scheduled update' : 'Schedule update') : selected ? 'Save changes' : 'Create room'}</Button></div></div>
      </form>
    </Modal>}
    {maintenanceDialog && <Modal title="Block a room for maintenance" onClose={closeMaintenance}>
      <ErrorBox message={error} />
      <p className="mb-4 text-sm text-muted">Dates use Manila time. Leave the end date empty for an open-ended closure. Reassign existing stays first.</p>
      <form className="space-y-4" onSubmit={maintenance}>
        <label className="booking-field">Room<select required value={maintenanceRoom} onChange={e=>setMaintenanceRoom(e.target.value)}><option value="">Choose a room</option>{rooms.map(room=><option key={room.id} value={room.id}>{room.room_number} · {room.room_type}</option>)}</select></label>
        <div className="grid gap-4 sm:grid-cols-2"><label className="booking-field">Start date<input required type="date" min={day()} value={maintenanceStart} onChange={e=>setMaintenanceStart(e.target.value)}/></label><label className="booking-field">End date, exclusive<input type="date" min={maintenanceStart} value={maintenanceEnd} onChange={e=>setMaintenanceEnd(e.target.value)}/></label></div>
        <label className="booking-field">Issue<textarea required minLength={3} maxLength={1000} value={maintenanceIssue} onChange={e=>setMaintenanceIssue(e.target.value)}/></label>
        <div className="flex justify-end gap-2 border-t border-border-soft pt-4"><Button type="button" variant="outline" onClick={closeMaintenance}>Cancel</Button><Button disabled={busy || !maintenanceRoom}>Record maintenance</Button></div>
      </form>
    </Modal>}
  </div>;
}

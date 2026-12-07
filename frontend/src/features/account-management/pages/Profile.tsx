import { Button } from '@/components/ui/button';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Camera, KeyRound, Mail, Save, Trash2, User } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { User as UserModel } from '../../../types/models';
import { ErrorBox, Success, PageHeader } from '../../../components/ui/common';
import { SECTION_LABEL } from '../../../lib/ui';
import { day } from '../../../utils/format';
import { timestamp } from '../../../utils/format';
import { useQuery } from '../../../hooks/useQuery';

type PrivacyRequest={id:string;request_reference:string;request_type:string;details:string;status:string;response_note:string|null;created_at:string};

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrator',
  hotel_staff: 'Hotel front desk',
  restaurant_staff: 'Restaurant desk',
  customer: 'Guest',
};

function roleLabel(role: string) {
  return ROLE_LABEL[role] ?? role;
}

export function Profile() {
  const { user, setUser } = useAuth();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const privacy=useQuery<{requests:PrivacyRequest[]}>('/auth/privacy-requests');
  const [privacyBusy,setPrivacyBusy]=useState(false);

  async function submitPrivacy(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setPrivacyBusy(true);setError('');setMessage('');
    const formElement=event.currentTarget;
    try{const form=new FormData(formElement);
      await api('/auth/privacy-requests',send('POST',{request_type:form.get('request_type'),details:form.get('details')}));
      formElement.reset();privacy.reload();setMessage('Privacy request sent. You can track it below.');
    }catch(cause){setError((cause as Error).message);}finally{setPrivacyBusy(false);}
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api<{ user: UserModel }>(
        '/auth/profile',
        send('PATCH', { ...d, date_of_birth: user?.role === 'customer' ? d.date_of_birth || null : user?.date_of_birth ?? null }),
      );
      setUser(result.user);
      setMessage('Profile saved.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function updatePhoto(file: File | null) {
    setError('');
    setMessage('');
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file && file.size > 12 * 1024 * 1024) {
      setError('Choose an image smaller than 12 MB.');
      return;
    }
    setPhotoBusy(true);
    try {
      let profile_image: string | null = null;
      if (file) {
        const bitmap = await createImageBitmap(file);
        const side = Math.min(bitmap.width, bitmap.height, 512);
        const canvas = document.createElement('canvas');
        canvas.width = side;
        canvas.height = side;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('This image could not be processed.');
        context.drawImage(
          bitmap,
          (bitmap.width - side) / 2,
          (bitmap.height - side) / 2,
          side,
          side,
          0,
          0,
          side,
          side,
        );
        bitmap.close();
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (result) => (result ? resolve(result) : reject(new Error('This image could not be processed.'))),
            'image/jpeg',
            0.84,
          ),
        );
        profile_image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('This image could not be read.'));
          reader.readAsDataURL(blob);
        });
      }
      const result = await api<{ user: UserModel }>('/auth/profile/photo', send('PATCH', { profile_image }));
      setUser(result.user);
      setMessage(file ? 'Profile picture updated.' : 'Profile picture removed.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPhotoBusy(false);
      if (photoInput.current) photoInput.current.value = '';
    }
  }

  if (!user) return null;

  const isStaff = user.role !== 'customer';
  const initials = `${user.first_name.charAt(0)}${user.last_name.charAt(0)}`.toUpperCase();
  const accountId = user.id.replace(/-/g, '').slice(0, 8).toUpperCase();

  return (
    <>
      <PageHeader title={isStaff ? 'Staff profile' : 'Profile'} />
      <div className="mx-auto flex max-w-[860px] flex-col gap-6">
        <ErrorBox message={error} />
        <Success message={message} />

        {/* Account card */}
        <section className="overflow-hidden rounded-2xl border border-border-soft bg-white shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
          <div className={`flex items-center gap-5 px-6 py-6 max-[500px]:flex-col max-[500px]:items-start max-[500px]:px-4 ${isStaff ? 'bg-white text-navy' : 'bg-navy text-cream'}`}>
            <div className="relative shrink-0">
              {user.profile_image ? (
                <img
                  className={`h-20 w-20 rounded-full object-cover ${isStaff ? 'border border-border' : 'border-2 border-gold'}`}
                  src={user.profile_image}
                  alt=""
                />
              ) : (
                <div className={`flex h-20 w-20 items-center justify-center rounded-full text-2xl font-semibold ${isStaff ? 'border border-border bg-cream text-navy' : 'border-2 border-gold bg-navy-mid text-gold-soft'}`}>
                  {initials}
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className={isStaff ? 'text-sm font-medium text-muted' : `${SECTION_LABEL} !text-gold-soft`}>{roleLabel(user.role)}</p>
              <h2 className={`mt-1 truncate text-2xl font-semibold ${isStaff ? 'text-navy' : 'text-white'}`}>
                {user.first_name} {user.last_name}
              </h2>
              <p className={`mt-1 flex items-center gap-1.5 truncate text-sm ${isStaff ? 'text-muted' : 'text-cream/80'}`}>
                <Mail size={14} aria-hidden="true" />
                {user.email}
              </p>
            </div>
            <div className={`shrink-0 rounded-lg border px-3 py-2 text-right max-[500px]:text-left ${isStaff ? 'border-border-soft bg-surface' : 'border-white/15 bg-white/5'}`}>
              <p className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${isStaff ? 'text-muted' : 'text-gold-soft'}`}>{isStaff ? 'Staff account ID' : 'Member ID'}</p>
              <p className={`mt-0.5 font-mono text-sm ${isStaff ? 'text-navy' : 'text-white'}`}>{accountId}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-surface px-6 py-4 max-[500px]:px-4">
            <div className="flex items-center gap-2 text-sm text-muted">
              <Camera size={15} aria-hidden="true" />
              JPG, PNG, or WebP · max 12 MB · square works best
            </div>
            <div className="flex flex-wrap gap-2">
              {isStaff && (
                <Button asChild variant="outline">
                  <Link to="/forgot-password"><KeyRound size={15} aria-hidden="true" />Reset password</Link>
                </Button>
              )}
              <input
                ref={photoInput}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Choose a profile picture"
                onChange={(event) => void updatePhoto(event.currentTarget.files?.[0] ?? null)}
              />
              <Button
                type="button"
                disabled={photoBusy}
                onClick={() => photoInput.current?.click()}
              >
                <Camera size={15} aria-hidden="true" />
                {photoBusy ? 'Saving…' : user.profile_image ? 'Change photo' : 'Add photo'}
              </Button>
              {user.profile_image && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={photoBusy}
                  onClick={() => void updatePhoto(null)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* Guest details form */}
        {!isStaff && <section className="rounded-2xl border border-border-soft bg-white p-6 shadow-[0_10px_28px_rgba(30,45,74,0.06)] max-[500px]:p-4">
          <div className="mb-5 flex items-center gap-2">
            <User size={16} className="text-gold" aria-hidden="true" />
            <h3 className="m-0 text-lg font-semibold text-navy">Personal details</h3>
          </div>
          <form className="grid grid-cols-2 gap-4 max-[560px]:grid-cols-1" onSubmit={submit}>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
              First name
              <input
                className="min-h-11 rounded-lg border border-border bg-white px-3 font-normal text-navy outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20"
                name="first_name"
                defaultValue={user.first_name}
                required
                maxLength={80}
                autoComplete="given-name"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
              Last name
              <input
                className="min-h-11 rounded-lg border border-border bg-white px-3 font-normal text-navy outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20"
                name="last_name"
                defaultValue={user.last_name}
                required
                maxLength={80}
                autoComplete="family-name"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
              Phone number
              <input
                className="min-h-11 rounded-lg border border-border bg-white px-3 font-normal text-navy outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20"
                name="phone_number"
                type="tel"
                defaultValue={user.phone_number}
                placeholder="+63 917 123 4567"
                pattern="\+[1-9][0-9 ]{6,18}"
                title="Include the country calling code"
                required
                minLength={12}
                maxLength={18}
                autoComplete="tel"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
              Date of birth <span className="font-normal text-muted">(optional)</span>
              <input
                className="min-h-11 rounded-lg border border-border bg-white px-3 font-normal text-navy outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20"
                type="date"
                name="date_of_birth"
                defaultValue={user.date_of_birth ?? ''}
                max={day()}
              />
            </label>
            <label className="col-span-full flex flex-col gap-1.5 text-sm font-semibold text-navy max-[560px]:col-span-auto">
              Email
              <input
                className="min-h-11 rounded-lg border border-border bg-surface px-3 font-normal text-muted"
                value={user.email}
                disabled
                readOnly
              />
              <span className="text-xs font-normal text-muted">Contact the front desk to change your email.</span>
            </label>
            <div className="col-span-full mt-1 flex flex-wrap items-center gap-3 max-[560px]:col-span-auto">
              <Button disabled={busy}>
                <Save size={15} aria-hidden="true" />
                {busy ? 'Saving…' : 'Save profile'}
              </Button>
              <Button asChild variant="outline">
                <Link to="/forgot-password"><KeyRound size={15} aria-hidden="true" />Reset password</Link>
              </Button>
            </div>
          </form>
        </section>}
        {!isStaff && <section className="rounded-2xl border border-border-soft bg-white p-6 shadow-[0_10px_28px_rgba(30,45,74,0.06)] max-[500px]:p-4">
          <h3 className="mb-2 text-lg font-semibold text-navy">Your data requests</h3>
          <p className="mb-4 text-sm text-muted">Request access, a correction, erasure review, or an objection to processing. An erasure request is reviewed against booking and record-keeping duties; it does not instantly delete transaction history. Do not enter ID numbers or medical details here.</p>
          <form className="grid gap-3" onSubmit={submitPrivacy}>
            <label className="booking-field">Request type<select required name="request_type"><option value="access">Access to my data</option><option value="correction">Correct my data</option><option value="erasure">Review erasure</option><option value="objection">Object to processing</option></select></label>
            <label className="booking-field">What do you need?<textarea required minLength={10} maxLength={1000} name="details" placeholder="Describe the records or correction you are asking about."/></label>
            <Button disabled={privacyBusy}>{privacyBusy?'Sending…':'Send request'}</Button>
          </form>
          <div className="mt-6 border-t border-border-soft pt-4"><h4 className="mb-2 font-semibold text-navy">Request history</h4>
            <ErrorBox message={privacy.error}/>
            {privacy.data?.requests.length ? <ul className="space-y-3">{privacy.data.requests.map(item=><li key={item.id} className="rounded-lg border border-border-soft p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2"><strong>{item.request_reference} · {item.request_type}</strong><span>{item.status.replace('_',' ')} · {timestamp(item.created_at)}</span></div>
              <p className="mt-2">{item.details}</p>{item.response_note&&<p className="mt-2 rounded-lg bg-surface p-3"><strong>Response:</strong> {item.response_note}</p>}
            </li>)}</ul>:<p className="text-sm text-muted">No requests yet.</p>}
          </div>
        </section>}
      </div>
    </>
  );
}

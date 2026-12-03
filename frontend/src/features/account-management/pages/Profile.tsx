import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { User } from '../../../types/models';
import { ErrorBox, Success, PageHeader } from '../../../components/ui/common';
import { day } from '../../../utils/format';
export function Profile() {
  const { user, setUser } = useAuth(),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
    const photoInput = useRef<HTMLInputElement>(null);
    const [photoBusy, setPhotoBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api<{ user: User }>(
        '/auth/profile',
        send('PATCH', { ...d, date_of_birth: d.date_of_birth || null }),
      );
      setUser(result.user);
      setMessage('Profile updated.');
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
          (result) =>
            result
              ? resolve(result)
              : reject(new Error('This image could not be processed.')),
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

    const result = await api<{ user: User }>(
      '/auth/profile/photo',
      send('PATCH', { profile_image }),
    );

    setUser(result.user);
    setMessage(file ? 'Profile picture updated.' : 'Profile picture removed.');
  } catch (e) {
    setError((e as Error).message);
  } finally {
    setPhotoBusy(false);
    if (photoInput.current) photoInput.current.value = '';
  }
}
  return (
    <>
      <PageHeader title="Profile" />
      <div className="max-w-[720px] rounded-xl border border-[#e4dfd7] bg-white p-[26px] shadow-[0_10px_28px_rgba(84,34,14,.06)] max-[500px]:p-[19px]">
        <ErrorBox message={error} />
        <Success message={message} />
        <section className="mb-6 flex items-center gap-5 border-b border-[#e8edf5] pb-6">
  {user!.profile_image ? (
    <img
      className="h-24 w-24 shrink-0 rounded-full border-2 border-[#b08d57] object-cover"
      src={user!.profile_image}
      alt="Your profile"
    />
  ) : (
    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-2 border-[#b08d57] bg-[#f4f1ec] font-sans text-3xl text-[#5a6578]">
      {user!.first_name.charAt(0).toUpperCase()}
    </div>
  )}

  <div>
    <p className="m-0 text-xs font-semibold uppercase tracking-[.12em] text-[#b08d57]">
      {user!.role === 'admin' ? 'Administrator' : user!.role === 'hotel_staff' ? 'Hotel front desk' : user!.role === 'restaurant_staff' ? 'Restaurant desk' : 'Guest account'}
    </p>
    <h2 className="mb-1 mt-1 font-sans text-2xl font-semibold text-[#1e2d4a]">
      {user!.first_name} {user!.last_name}
    </h2>
    <p className="m-0 text-sm text-[#5a6578]">{user!.email}</p>
    <p className="mb-0 mt-1 font-mono text-[11px] tracking-wide text-[#5a6578]">
      Staff ID {user!.id.replace(/-/g, '').slice(0, 8).toUpperCase()}
    </p>
  </div>
</section>
        <section className="mb-6 border-b border-[#e8edf5] pb-6">
          <h2 className="mb-1 font-sans text-lg font-semibold text-[#1e2d4a]">Profile picture</h2>
          <p className="mb-3 text-sm text-[#5a6578]">JPG, PNG, or WebP, up to 12 MB.</p>
          <input
            ref={photoInput}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Choose a profile picture"
            onChange={(event) =>
              void updatePhoto(event.currentTarget.files?.[0] ?? null)
            }
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg border border-[#1f7a4d] bg-[#1f7a4d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#18633e] disabled:opacity-50"
              disabled={photoBusy}
              onClick={() => photoInput.current?.click()}
            >
              {photoBusy ? 'Saving…' : user!.profile_image ? 'Change photo' : 'Add photo'}
            </button>
            {user!.profile_image && (
              <button
                type="button"
                className="rounded-lg border border-[#d4c4b0] bg-white px-4 py-2 text-sm font-semibold text-[#1e2d4a] hover:bg-[#f4f1ec] disabled:opacity-50"
                disabled={photoBusy}
                onClick={() => void updatePhoto(null)}
              >
                Remove
              </button>
            )}
          </div>
        </section>
        <form className="grid grid-cols-2 gap-[18px] max-[500px]:grid-cols-1" onSubmit={submit}>
          <label>
            First name
            <input name="first_name" defaultValue={user!.first_name} required maxLength={80} />
          </label>
          <label>
            Last name
            <input name="last_name" defaultValue={user!.last_name} required maxLength={80} />
          </label>
          <label>
            Phone number
            <input
              name="phone_number"
              type="tel"
              defaultValue={user!.phone_number.startsWith('+63') ? user!.phone_number : '+63 '}
              placeholder="+63 917 123 4567"
              pattern="\+63[0-9 ]{9,14}"
              title="Use a Philippine number beginning with +63"
              required
              minLength={12}
              maxLength={18}
            />
          </label>
          <label>
            Date of birth <span className="text-[#5a6578]">(optional)</span>
            <input type="date" name="date_of_birth" defaultValue={user!.date_of_birth ?? ''} max={day()} />
          </label>
          <label className="col-span-full max-[500px]:col-span-auto">
            Email
            <input value={user!.email} disabled />
          </label>
          <div className="col-span-full max-[500px]:col-span-auto">
            <button
              className="rounded-lg border border-[#1f7a4d] bg-[#1f7a4d] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#18633e] disabled:opacity-50"
              disabled={busy}
            >
              {busy ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

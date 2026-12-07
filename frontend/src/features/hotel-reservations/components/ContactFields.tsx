import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';

export type ContactDetails = {
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  special_requests: string;
};

function phone(value = '') {
  return value || '';
}

export function ContactFields({ value, onChange }: { value?: ContactDetails; onChange?: (value: ContactDetails) => void } = {}) {
  const { user } = useAuth();
  const fieldClass = '!min-h-[44px] !rounded-lg !border !border-[#d4c4b0] !bg-white !px-4 !py-2 !font-sans !text-sm !text-[#1e2d4a] focus:!border-[#1e2d4a] focus:!outline-none focus:!ring-2 focus:!ring-[#1e2d4a]/20';
  const update = (field: keyof ContactDetails, next: string) => value && onChange?.({ ...value, [field]: next });
  return (
    <>
      <label className="col-span-full flex flex-col gap-[7px] font-sans text-sm text-[#1e2d4a]">
        Contact name
        <input
          className={fieldClass}
          name="contact_name"
          {...(value ? { value: value.contact_name, onChange: (event) => update('contact_name', event.target.value) } : { defaultValue: user ? `${user.first_name} ${user.last_name}` : '' })}
          required
          minLength={2}
          maxLength={160}
        />
      </label>
      <label className="flex flex-col gap-[7px] font-sans text-sm text-[#1e2d4a]">
        Email
        <input className={fieldClass} name="contact_email" type="email" {...(value ? { value: value.contact_email, onChange: (event) => update('contact_email', event.target.value) } : { defaultValue: user?.email })} required maxLength={254} />
      </label>
      <label className="flex flex-col gap-[7px] font-sans text-sm text-[#1e2d4a]">
        Phone number
        <input
          className={fieldClass}
          name="contact_phone"
          type="tel"
          {...(value ? { value: value.contact_phone, onChange: (event) => update('contact_phone', event.target.value) } : { defaultValue: phone(user?.phone_number) })}
          placeholder="+63 917 123 4567"
          pattern="\+[1-9][0-9 ]{6,18}"
          title="Include the country calling code"
          required
          minLength={8}
          maxLength={20}
          autoComplete="tel"
        />
      </label>
      <label className="col-span-full flex flex-col gap-[7px] font-sans text-sm text-[#1e2d4a]">
        Special requests <span className="text-[#5a6578]">(optional)</span>
        <textarea className={`${fieldClass} min-h-24 resize-y`} name="special_requests" {...(value ? { value: value.special_requests, onChange: (event) => update('special_requests', event.target.value) } : {})} maxLength={2000} rows={3} placeholder="Requests" />
      </label>
    </>
  );
}

export function PrivacyNotice() {
  const property=useQuery<{legal_name:string;contact_email:string|null;policy_url:string|null}>('/property/privacy');
  return <details className="my-3 text-sm text-muted">
    <summary className="cursor-pointer font-semibold text-navy">How we use your information</summary>
    <p className="mt-2">{property.data?.legal_name??'La Illustrada'} uses your name, contact details and booking requests to arrange your visit, send updates and resolve payment questions. The relevant reception team can access your reservation. Online deposits use Xendit and booking messages use our email provider. Signed-in guests can track access, correction, erasure-review and objection requests in Profile. Please leave identification numbers and medical details out of special requests.</p>
    {property.data?.contact_email&&<p className="mt-2">Privacy contact: <a href={'mailto:'+property.data.contact_email}>{property.data.contact_email}</a></p>}
    {property.data?.policy_url?<p className="mt-2"><a href={property.data.policy_url} target="_blank" rel="noreferrer">Read the full privacy policy, including retention periods and your rights</a></p>:<p className="mt-2">The property must publish its operator contact and retention periods before live use.</p>}
  </details>;
}

export function bookingLogin(path: string) {
  localStorage.setItem('booking-return', path);
  return { from: path };
}

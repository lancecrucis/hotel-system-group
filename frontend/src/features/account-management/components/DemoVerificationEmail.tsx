import { Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';

function DemoEmailPreview({ recipient, link, subject, body, action, expiry }: { recipient: string; link: string; subject: string; body: string; action: string; expiry: string }) {
  return (
    <section aria-label={`Demo email: ${subject}`} className="mt-5 overflow-hidden rounded-xl border border-[#d4c4b0] bg-white text-[#1e2d4a]">
      <div className="flex items-center gap-2 border-b border-[#e8ded1] bg-[#f4f1ec] px-4 py-3 text-xs font-medium text-[#40506b]">
        <Mail size={16} aria-hidden="true" /> Demo inbox preview · No external email was sent
      </div>
      <div className="space-y-1 border-b border-[#e8ded1] px-4 py-4 text-sm">
        <p><span className="text-[#5a6578]">From</span> <span className="ml-2">La Illustrada Hotel (demo)</span></p>
        <p><span className="text-[#5a6578]">To</span> <span className="ml-5 break-all">{recipient}</span></p>
        <p><span className="text-[#5a6578]">Subject</span> <strong className="ml-2 font-semibold">{subject}</strong></p>
      </div>
      <div className="space-y-4 px-4 py-5 text-sm leading-relaxed">
        <p>{body}</p>
        <Button asChild><a href={link}>{action}</a></Button>
        <p className="text-xs text-[#5a6578]">{expiry} It works in this local demo.</p>
      </div>
    </section>
  );
}

export function DemoVerificationEmail({ recipient, link }: { recipient: string; link: string }) {
  return <DemoEmailPreview recipient={recipient} link={link} subject="Verify your email" body="Welcome to La Illustrada. Confirm your email address to finish setting up your account." action="Verify email address" expiry="This link expires in 1 hour." />;
}

export function DemoPasswordResetEmail({ recipient, link }: { recipient: string; link: string }) {
  return <DemoEmailPreview recipient={recipient} link={link} subject="Reset your password" body="We received a request to reset your La Illustrada password. Use the button below to choose a new one. If you did not request this, you can ignore this message." action="Reset password" expiry="This link expires in 15 minutes." />;
}

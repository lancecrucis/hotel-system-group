import { Button } from '@/components/ui/button';
import { Modal } from '../ui/common';

export function SignOutConfirm({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return <Modal title="Sign out?" onClose={onCancel}>
    <p className="mb-5 text-sm text-muted">Are you sure you want to sign out of your account?</p>
    <div className="flex justify-end gap-2">
      <Button type="button" size="sm" variant="outline" onClick={onCancel}>Stay signed in</Button>
      <Button type="button" size="sm" onClick={onConfirm}>Sign out</Button>
    </div>
  </Modal>;
}

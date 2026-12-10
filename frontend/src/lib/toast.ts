import { toast } from 'react-hot-toast';

/**
 * Stable toast ids keep one live toast per concern, so repeated actions
 * replace the previous message instead of stacking duplicates.
 */
const ids = {
  action: 'action',
  auth: 'auth',
  export: 'export',
} as const;

type Key = keyof typeof ids;

export const notify = {
  success: (message: string, key: Key = 'action') => toast.success(message, { id: ids[key] }),
  error: (message: string, key: Key = 'action') => toast.error(message, { id: ids[key], duration: 6000 }),
  loading: (message: string, key: Key = 'action') => toast.loading(message, { id: ids[key] }),
  dismiss: (key: Key = 'action') => toast.dismiss(ids[key]),
};

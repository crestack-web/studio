import { redirect } from 'next/navigation';

/** Support inbox lives at /admin/support; this route used to render a blank placeholder page. */
export default function AdminSupportNewCustomersPage() {
  redirect('/admin/support');
}

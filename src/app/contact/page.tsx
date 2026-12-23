import { redirect } from 'next/navigation';

/** Contact lives in the support centre; this route used to render a blank page. */
export default function ContactPage() {
  redirect('/welcome/support');
}

import { redirect } from 'next/navigation';

/** Signup lives at /welcome/signup (also enforced by next.config redirects); this route used to render a blank page. */
export default function SignupPage() {
  redirect('/welcome/signup');
}

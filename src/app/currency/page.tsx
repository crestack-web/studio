import { redirect } from 'next/navigation';

/** Currency is set automatically from the country chosen during signup; this route used to render a blank page. */
export default function CurrencyPage() {
  redirect('/welcome/signup');
}

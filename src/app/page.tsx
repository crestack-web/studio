/**
 * Public homepage (/) — same experience as /welcome.
 * Re-export so TrustedBy (company logos) and Presence (countries)
 * stay in one place and neither section is dropped.
 * generateMetadata is re-exported too, so / gets the same
 * country-detected, translated title/OG share preview as /welcome.
 */
export { default, generateMetadata, dynamic } from './welcome/page';

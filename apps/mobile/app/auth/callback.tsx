// The OAuth redirect lands here when the browser hands the link to the app
// itself; the sign-in screen finishes the exchange, so just move on.
import { Redirect } from 'expo-router';

export default function AuthCallback() {
  return <Redirect href="/" />;
}

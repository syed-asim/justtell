import { Redirect } from 'expo-router';

/** An old link, or a screen that isn't there: open the app. */
export default function NotFound() { return <Redirect href="/" />; }

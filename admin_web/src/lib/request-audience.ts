import { onIdTokenChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { audienceOf, type PackageAudience } from "@/lib/package-request-options";

// Who is asking for the companies of "Send a package" (docs/HIDE_BUSINESS_NAMES.md rule 9): the server names them
// for a customer with an account, so the form loads them again when someone signs in or out.

/** Calls back with the audience as soon as the saved sign-in is known, and again when it changes. */
export function watchPackageAudience(onChange: (audience: PackageAudience) => void): () => void {
  return onIdTokenChanged(auth, (user: User | null) => onChange(audienceOf(user)));
}

/** The audience once the saved sign-in is known. */
export async function packageAudience(): Promise<PackageAudience> {
  await auth.authStateReady();
  return audienceOf(auth.currentUser);
}

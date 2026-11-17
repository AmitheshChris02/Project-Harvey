import { useAuth } from '../app/providers';

type Party = { id: string; name: string } | undefined | null;

/**
 * Returns a predicate telling whether a party (issuer, obligor, owner…) is the signed-in user's
 * organisation. The real API identifies parties by organisation id; the mock layer uses
 * name-based slugs — so we match on user id, organisation id or organisation name.
 */
export function useOrgMatch() {
  const { user } = useAuth();
  return (p: Party) =>
    !!user &&
    !!p &&
    (p.id === user.id ||
      (!!user.organizationId && p.id === user.organizationId) ||
      p.name === user.organization);
}

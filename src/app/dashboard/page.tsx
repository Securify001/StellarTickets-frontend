'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useRequireAuth } from '@/lib/use-require-auth';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { INDUSTRIES, INDUSTRY_LABELS, type Organization } from '@/lib/types';
import { FormError } from '@/components/form-error';
import { WalletConnectButton } from '@/components/wallet-connect-button';
import { Button } from '@/components/button';
import { FieldHint, FormField, Input, Select } from '@/components/form-field';

export default function DashboardPage() {
  const { user, loading, refresh } = useAuth();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const slugEditedRef = useRef(false);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [industry, setIndustry] = useState<(typeof INDUSTRIES)[number]>('CONCERTS');
  const [stellarAccount, setStellarAccount] = useState(user?.stellarPublicKey ?? '');
  // True once the user edits the field, so wallet updates stop overriding their input.
  const stellarAccountTouched = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function slugify(value: string) {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/[\s-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function handleNameChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    setName(value);
    if (!slugEditedRef.current) {
      setSlug(slugify(value));
    }
  }

  function handleSlugChange(e: React.ChangeEvent<HTMLInputElement>) {
    slugEditedRef.current = true;
    setSlug(e.target.value);
    setSlugError(null);
  }

  function handleSlugBlur(e: React.FocusEvent<HTMLInputElement>) {
    const value = e.target.value;
    if (value && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) {
      setSlugError(SLUG_VALIDATION_MESSAGE);
    }
  }

  const SLUG_VALIDATION_MESSAGE =
    'Use lowercase letters, numbers, and single hyphens between words (e.g. my-organization).';

  useRequireAuth();

  useEffect(() => {
    if (stellarAccountTouched.current) return;
    setStellarAccount(user?.stellarPublicKey ?? '');
  }, [user?.stellarPublicKey]);

  useEffect(() => {
    if (!user) return;

    async function loadOrgs() {
      const res = await apiFetch<Organization[]>('/organizations/mine');
      setOrgs(res);
      setLoadingOrgs(false);
    }
    void loadOrgs();
  }, [user]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const org = await apiFetch<Organization>('/organizations', {
        method: 'POST',
        body: { name, slug, industry, stellarAccount },
      });
      await refresh();
      setOrgs((prev) => [org, ...prev]);
      setName('');
      setSlug('');
      slugEditedRef.current = false;
    } catch (err) {
      const msg = getErrorMessage(err, 'Could not create the organization.');
      if (/slug/i.test(msg)) {
        setSlugError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !user) return null;

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="font-heading text-3xl font-bold">Your organizations</h1>
      <div className="mt-4">
        <WalletConnectButton />
      </div>

      {loadingOrgs ? (
        <p className="mt-8 text-muted">Loading…</p>
      ) : orgs.length === 0 ? (
        <p className="mt-8 text-muted">You don’t have an organization yet — create one below.</p>
      ) : (
        <ul className="mt-8 flex flex-col gap-3">
          {orgs.map((org) => (
            <li key={org.id}>
              <Link
                href={`/dashboard/organizations/${org.id}`}
                className="block rounded-lg border border-border p-4 hover:bg-surface"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">{org.name}</span>
                  <span className="text-sm text-muted">{INDUSTRY_LABELS[org.industry]}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 font-heading text-xl font-bold">Create an organization</h2>
      <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-4">
        <FormError message={error} />
        <FormField label="Organization name">
          <Input
            required
            value={name}
            onChange={handleNameChange}
          />
        </FormField>
        <FormField label="Slug">
          <Input
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="my-organization"
            value={slug}
            onChange={handleSlugChange}
            onBlur={handleSlugBlur}
            aria-describedby={slugError ? 'slug-error slug-help' : 'slug-help'}
            aria-invalid={slugError ? true : undefined}
          />
          <FieldHint id="slug-help">
            {slug
              ? `Your organization identifier: ${slug} — lowercase letters, numbers and hyphens only.`
              : 'A short, unique identifier for your organization — lowercase letters, numbers and hyphens.'}
          </FieldHint>
          {slugError && <span id="slug-error" role="alert" className="text-xs text-danger">{slugError}</span>}
        </FormField>
        <FormField label="Industry">
          <Select
            value={industry}
            onChange={(e) => setIndustry(e.target.value as (typeof INDUSTRIES)[number])}
          >
            {INDUSTRIES.map((i) => (
              <option key={i} value={i}>
                {INDUSTRY_LABELS[i]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Stellar account (G…)">
          <Input
            required
            pattern="G[A-Z0-9]{55}"
            value={stellarAccount}
            onChange={(e) => {
              stellarAccountTouched.current = true;
              setStellarAccount(e.target.value);
            }}
            className="font-mono text-xs"
          />
          <FieldHint>
            The Stellar account that will sign on-chain writes for this organization — connect
            your wallet above to prefill your own address.
          </FieldHint>
        </FormField>
        <Button
          type="submit"
          loading={submitting}
          className="self-start"
        >
          {submitting ? 'Creating…' : 'Create organization'}
        </Button>
      </form>
    </div>
  );
}

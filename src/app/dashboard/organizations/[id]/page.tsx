"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { useRequireAuth } from "@/lib/use-require-auth";
import { apiFetch, getErrorMessage } from "@/lib/api";
import {
  INDUSTRIES,
  INDUSTRY_LABELS,
  type EventRecord,
  type Organization,
} from "@/lib/types";
import {
  eventResaleSettingsPayload,
  eventTimesPayload,
  formatEventDate,
} from "@/lib/event-details";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/button";
import { StatusBadge } from "@/components/status-badge";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { FieldHint, FormField, Input, Select } from "@/components/form-field";

export default function OrganizationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { user, loading } = useAuth();

  const [org, setOrg] = useState<Organization | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [name, setName] = useState("");
  const [category, setCategory] =
    useState<(typeof INDUSTRIES)[number]>("CONCERTS");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [resaleCapPercent, setResaleCapPercent] = useState("");
  const [royaltyPercent, setRoyaltyPercent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useRequireAuth();

  useEffect(() => {
    if (!user) return;
    Promise.all([
      apiFetch<Organization>(`/organizations/${id}`),
      apiFetch<EventRecord[]>(`/organizations/${id}/events`),
    ])
      .then(([orgRes, eventsRes]) => {
        setOrg(orgRes);
        setEvents(eventsRes);
        // Default the event category to the organization's industry
        setCategory(orgRes.industry);
      })
      .finally(() => setLoadingData(false));
  }, [id, user]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const times = eventTimesPayload(startsAt, endsAt);
    if ("error" in times) {
      setError(times.error);
      return;
    }

    const resaleSettings = eventResaleSettingsPayload(
      resaleCapPercent,
      royaltyPercent,
    );
    if ("error" in resaleSettings) {
      setError(resaleSettings.error);
      return;
    }

    setSubmitting(true);
    try {
      const event = await apiFetch<EventRecord>(`/organizations/${id}/events`, {
        method: "POST",
        body: {
          name,
          category,
          venue,
          ...times,
          ...resaleSettings,
        },
      });
      setEvents((prev) => [event, ...prev]);
      setName("");
      setCategory(org.industry);
      setVenue("");
      setStartsAt("");
      setEndsAt("");
      setResaleCapPercent("");
      setRoyaltyPercent("");
    } catch (err) {
      setError(getErrorMessage(err, "Could not create the event."));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !user || loadingData || !org) return null;

  const sortedEvents = [...events].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
  );

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <Breadcrumbs
        className="mb-6"
        items={[
          { label: "Dashboard", href: "/dashboard" },
          { label: org.name },
        ]}
      />
      <p className="text-sm text-muted">{INDUSTRY_LABELS[org.industry]}</p>
      <h1 className="font-heading text-3xl font-bold">{org.name}</h1>

      <h2 className="mt-10 font-heading text-xl font-bold">Events</h2>
      {sortedEvents.length === 0 ? (
        <p className="mt-4 text-muted">No events yet — create one below.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {sortedEvents.map((event) => (
            <li key={event.id}>
              <Link
                href={`/dashboard/events/${event.id}`}
                className="block rounded-lg border border-border p-4 hover:bg-surface"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">{event.name}</span>
                  <StatusBadge status={event.status} />
                </div>
                <p className="mt-1 text-sm text-muted">
                  {formatEventDate(event.startsAt)} · {event.venue}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 font-heading text-xl font-bold">Create an event</h2>
      <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-4">
        <FormError message={error} />
        <FormField label="Event name">
          <Input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </FormField>
        <FormField label="Category">
          <Select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as (typeof INDUSTRIES)[number])
            }
          >
            {INDUSTRIES.map((i) => (
              <option key={i} value={i}>
                {INDUSTRY_LABELS[i]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Venue">
          <Input
            required
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
          />
        </FormField>
        <FormField label="Starts at">
          <Input
            required
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </FormField>
        <FormField label="Ends at (optional)">
          <Input
            type="datetime-local"
            min={startsAt || undefined}
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </FormField>
        <FormField label="Maximum resale price (% of face value, optional)">
          <Input
            type="number"
            inputMode="decimal"
            min="100"
            max="500"
            step="0.01"
            placeholder="Use organization default"
            value={resaleCapPercent}
            onChange={(e) => setResaleCapPercent(e.target.value)}
          />
          <FieldHint>
            Leave blank to use the organization default. 120 means resales are
            capped at 1.2× face value; 100 means no markup is allowed.
          </FieldHint>
        </FormField>
        <FormField label="Organizer royalty on resale (%, optional)">
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            max="20"
            step="0.01"
            placeholder="Use organization default"
            value={royaltyPercent}
            onChange={(e) => setRoyaltyPercent(e.target.value)}
          />
          <FieldHint>
            Leave blank to use the organization default. Set to 0 for no
            royalty.
          </FieldHint>
        </FormField>
        <Button type="submit" loading={submitting} className="self-start">
          {submitting ? "Creating…" : "Create event"}
        </Button>
      </form>
    </div>
  );
}

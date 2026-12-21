"use client";

import { Clock3, MapPin, Navigation, Phone } from "lucide-react";

import { mapsLink, telLink } from "@/lib/to-us-route";

/**
 * Where to bring the package in the start country (docs/GUINEA_TO_USA.md): the office, its phone and hours, with
 * Maps and Call. Shown on "Request sent" and on the request's page; never while the company is still hidden.
 */
export function ToUsOfficeCard({ title, office, address, phone, originCity, hours = [] }: {
  /** Already in the page's language. */
  title: string;
  office: string;
  address: string;
  phone: string;
  originCity: string;
  hours?: string[];
}) {
  const maps = mapsLink(address, originCity);
  const tel = telLink(phone);
  return (
    <div className="tus-card tus-office">
      <h3 data-no-translate>{title}</h3>
      <div className="tus-band tus-office-place">
        <MapPin aria-hidden="true" size={22} />
        <div>
          <strong data-no-translate>{office}</strong>
          <span data-no-translate>{address}</span>
        </div>
      </div>
      {phone && (
        <p className="tus-office-row"><Phone aria-hidden="true" size={20} /><span data-no-translate>{phone}</span></p>
      )}
      {hours.length > 0 && (
        <p className="tus-office-row"><Clock3 aria-hidden="true" size={20} /><span data-no-translate>{hours.join(" · ")}</span></p>
      )}
      <div className="tus-office-actions">
        {maps && (
          <a className="tus-big-link" href={maps} rel="noopener noreferrer" target="_blank">
            <Navigation aria-hidden="true" size={20} /> <span>Open in Maps</span>
          </a>
        )}
        {tel && (
          <a className="tus-big-link" href={tel}>
            <Phone aria-hidden="true" size={20} /> <span>Call the office</span>
          </a>
        )}
      </div>
    </div>
  );
}

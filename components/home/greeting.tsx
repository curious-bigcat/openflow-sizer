'use client';

import { useEffect, useState } from 'react';

function partOfDay(hour: number) {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Uses the browser's clock, so the greeting matches the viewer's time zone. */
export function Greeting({ name }: { name: string }) {
  const [salutation, setSalutation] = useState('Hello');
  useEffect(() => setSalutation(partOfDay(new Date().getHours())), []);
  return (
    <>
      {salutation}, <span className="text-primary">{name}</span>
    </>
  );
}

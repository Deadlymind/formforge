"use client";
import { useEffect, useState } from "react";

/** The address that leads nowhere, filled into the form. */
export function LostNumber() {
  const [address, setAddress] = useState("…");
  useEffect(() => {
    try {
      setAddress(decodeURI(location.pathname));
    } catch {
      setAddress(location.pathname);
    }
  }, []);
  return (
    <div className="cell">
      <span>Form number</span>
      <output data-user-content="">{address}</output>
    </div>
  );
}

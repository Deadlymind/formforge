export const guide = {
  kind: "PDF forms",
  input: "PDF",
  output: "PDF",
  steps: [
    "Open an unsigned, unencrypted PDF and select a page.",
    "Add a field, give it a unique name and drag its handles to fit the page.",
    "Export the fillable PDF and test it in a form-compatible reader.",
  ],
  question: "Can I edit existing fields?",
  answer:
    "Existing standard fields are preserved. You can move and edit the new fields you add here.",
} as const;

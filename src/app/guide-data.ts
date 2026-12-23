export const guide = {
  kind: "PDF forms",
  input: "PDF",
  output: "PDF",
  steps: [
    "Open an unsigned, unencrypted PDF and select a page.",
    "Add a field, give it a unique name and drag the corner handle to resize it.",
    "Export the fillable PDF and test it in a form-compatible reader.",
  ],
  question: "Can I edit existing fields?",
  answer:
    "Existing standard fields stay unchanged. You can move and edit only the fields you add here.",
} as const;

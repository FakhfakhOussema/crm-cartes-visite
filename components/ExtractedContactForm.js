"use client";

import { useRef, useState } from "react";
import ContactFields, { validateContactValues } from "@/components/ContactFields";
import DuplicateContactModal from "@/components/DuplicateContactModal";
import ExtractionAttempts, { ServiceBadge } from "@/components/ExtractionAttempts";
import { insertContact, uploadCardImage } from "@/lib/contacts";
import { findDuplicates } from "@/lib/duplicates";

// Form pre-filled with the data extracted from the card; editable before the contact is finally added.
export default function ExtractedContactForm({
  file,
  previewUrl,
  initialValues,
  readBy, // { source, model, seconds, attempts }: what read the card
  onBack,
  onClose,
  onContactAdded,
  existingContacts,
}) {
  const [values, setValues] = useState(initialValues);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [duplicateMatches, setDuplicateMatches] = useState(null); // contacts that look like this one
  // URL of the image already uploaded: if the insert fails, a new attempt does not upload the file again.
  const uploadedUrlRef = useRef(null);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const validationError = validateContactValues(values);
    if (validationError) {
      setError(validationError);
      return;
    }

    // Already in the list: the user decides (add anyway, or cancel) before the image is uploaded or anything saved.
    const matches = findDuplicates(existingContacts, values);
    if (matches.length > 0) {
      setError(null);
      setDuplicateMatches(matches);
      return;
    }
    save();
  }

  async function save() {
    setError(null);
    setIsSubmitting(true);

    try {
      if (!uploadedUrlRef.current) {
        uploadedUrlRef.current = await uploadCardImage(file);
      }
    } catch (uploadError) {
      setError(`The image could not be uploaded: ${uploadError.message}`);
      setIsSubmitting(false);
      return;
    }

    try {
      const contact = await insertContact(values, uploadedUrlRef.current);
      onContactAdded(contact);
      // The parent unmounts the modal: all the state (image, form) is reset.
      onClose();
    } catch (insertError) {
      setError(`The contact could not be added: ${insertError.message}`);
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
            {/* Local blob URL: next/image adds nothing here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Imported business card"
              className="h-14 w-20 shrink-0 rounded-md border border-gray-200 bg-white object-cover"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-700">{file.name}</p>
              <p className="text-xs text-gray-500">
                Information extracted automatically: check it and correct it if needed.
              </p>
              {readBy && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                  <ServiceBadge source={readBy.source} />
                  <span className="break-all">{readBy.model}</span>
                  <span>{readBy.seconds} s</span>
                </p>
              )}
            </div>
          </div>

          {readBy?.source === "local" && (
            <p
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
            >
              The AI services were unavailable, so the card was read in a simpler way. Check every field carefully.
            </p>
          )}

          <ContactFields values={values} onChange={handleChange} disabled={isSubmitting} />

          {/* Only useful when something went wrong before the model that answered. */}
          {readBy?.attempts.some(({ status }) => status !== "success") && (
            <ExtractionAttempts attempts={readBy.attempts} />
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </p>
          )}
        </div>

        <div className="sticky bottom-0 flex justify-end gap-3 border-t border-gray-200 bg-gray-50 px-6 py-4">
          <button
            type="button"
            onClick={onBack}
            disabled={isSubmitting}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Adding..." : "Confirm and add"}
          </button>
        </div>
      </form>

      {duplicateMatches && (
        <DuplicateContactModal
          matches={duplicateMatches}
          onCancel={() => setDuplicateMatches(null)}
          onConfirm={() => {
            setDuplicateMatches(null);
            save();
          }}
        />
      )}
    </>
  );
}

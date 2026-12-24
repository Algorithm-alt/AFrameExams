/*
 * ALGORITHM HAVEN RESORT - presentation configuration.
 *
 * Replace the placeholders below with real resort details when provided.
 * No contact information is invented here, and no booking backend is configured.
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});
  const PLACEHOLDER = 'Not yet available';

  R.config = {
    contact: {
      address: PLACEHOLDER,
      telephone: PLACEHOLDER,
      email: PLACEHOLDER,
      hours: 'Open 24 hours',
      social: [
        { label: 'Instagram', url: '', value: PLACEHOLDER },
        { label: 'Facebook', url: '', value: PLACEHOLDER },
        { label: 'Travel journal', url: '', value: PLACEHOLDER },
      ],
      note: 'Our contact details are not yet published. You can still prepare a copy of your enquiry to share later.',
    },

    inquiry: {
      note: 'Prepare a draft to review and copy. This website does not send or save enquiries, check availability or reserve a place.',
      maxGuests: 12,
      types: [
        { value: 'villa-garden', label: 'Accommodation — Garden Villa' },
        { value: 'villa-lagoon', label: 'Accommodation — Lagoon Villa' },
        { value: 'dining', label: 'Dining — The Canopy Restaurant' },
        { value: 'conference', label: 'Conference & Events' },
        { value: 'fitness', label: 'Fitness & Wellness' },
      ],
    },
  };
})();

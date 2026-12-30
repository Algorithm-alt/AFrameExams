/*
 * ALGORITHM OASIS RESORT - presentation configuration.
 *
 * Demo contact details for the fictional resort. Replace them with real
 * details before publishing; no booking backend is configured.
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});

  R.config = {
    contact: {
      address: 'Oasis Beach Road, Ada Foah, Greater Accra Region, Ghana',
      telephone: '+233 30 290 0100',
      email: 'reservations@algorithmoasis.com',
      hours: 'Open 24 hours',
      social: [
        { label: 'Instagram', url: 'https://www.instagram.com/algorithmoasisresort', value: '@algorithmoasisresort' },
        { label: 'Facebook', url: 'https://www.facebook.com/algorithmoasisresort', value: '/algorithmoasisresort' },
        { label: 'YouTube', url: 'https://www.youtube.com/@algorithmoasisresort', value: '@algorithmoasisresort' },
      ],
      note: 'Our reservations team is happy to help you plan your stay. Call, email or prepare an enquiry below.',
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

/*
 * ALGORITHM OASIS RESORT - facility content data.
 *
 * Each facility describes its copy for the website/panels plus its tour viewpoint and
 * floating marker position.
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});

  const FACILITIES = {
    reception: {
      id: 'reception',
      order: 1,
      name: 'Grand Reception & Entrance',
      shortName: 'Grand Reception',
      kicker: 'Arrival & Concierge',
      tagline: 'Your first breath of the oasis.',
      commentary:
        'We begin at the ceremonial heart of the resort: an open-air pavilion framed by timber colonnades and a deep teal roof. Ring the brass service bell for a welcome, or read the resort directory before setting out.',
      summary:
        'A light-filled tropical pavilion where a chilled welcome, a private concierge and the promise of the island beyond begin your stay.',
      description:
        'The Grand Reception is the ceremonial heart of Algorithm Oasis. Its modern tropical pavilion opens on both sides to catch the trade winds, framed by timber slats, stone plinths and a hand-finished brass bell. Guests arrive on the plaza before stepping beneath the deep teal roof to check in, plan excursions or sink into the lounge seating with a fresh coconut.',
      highlights: [
        'Open-air arrival pavilion with a 30-metre colonnade',
        'Concierge desk, resort directory and orientation guidance',
        'Lounge seating with coffee table and reading corners',
        'Brass service bell — ring it for a personal welcome',
        '24-hour reception and luggage assistance',
      ],
      facts: [
        { label: 'Hours', value: 'Open 24 hours' },
        { label: 'Check-in', value: 'From 14:00' },
        { label: 'Check-out', value: 'Until 12:00' },
        { label: 'Concierge', value: 'Excursions & transfers' },
      ],
      view: { x: 0, z: 38.5, yaw: 0, pitch: 0.16 },
      marker: { x: -5.35, y: 2.6, z: 35.7 },
      image: 'assets/images/facility-reception.jpg',
    },

    pool: {
      id: 'pool',
      order: 2,
      name: 'Pool & Poolside',
      shortName: 'Pool & Poolside',
      kicker: 'Swimming & Relaxation',
      tagline: 'An oasis at the centre of the resort.',
      commentary:
        'The 22-metre pool is the bright centre of the grounds, bordered by teak loungers, ivory parasols and a thatched pool bar. Look for the gradual entry steps and the raised spa with its bubbling jets.',
      summary:
        'A generous 22-metre pool wrapped in deep sun deck, shaded loungers, a thatched pool bar and a bubbling spa.',
      description:
        'The centrepiece pool is designed for slow mornings and golden afternoons. Swim laps in the 22-metre main pool, drift to the shallow entry steps, or claim a teak lounger beneath an ivory parasol. The Poolside Bar serves cold-pressed juices and sunset cocktails under a thatched roof, while the raised spa feature offers warm jets with a view across the deck.',
      highlights: [
        '22-metre pool with animated water and shallow entry steps',
        'Nine teak sun loungers, parasols and side tables',
        'Thatched Poolside Bar with counter seating',
        'Raised spa basin with eight bubbling jets',
        'Dedicated guest information board by the deck',
      ],
      facts: [
        { label: 'Hours', value: 'Daily 07:00 – 22:00' },
        { label: 'Pool length', value: '22 metres' },
        { label: 'Entry', value: 'Gradual shallow steps' },
        { label: 'Towels', value: 'At the poolside bar' },
      ],
      view: { x: 26.5, z: 13.5, yaw: -0.12, pitch: -0.13 },
      marker: { x: 20.5, y: 3.0, z: 17.0 },
      image: 'assets/images/facility-pool.jpg',
    },

    garden: {
      id: 'garden',
      order: 3,
      name: 'Tropical Garden & Promenade',
      shortName: 'Tropical Garden',
      kicker: 'Landscape & Serenity',
      tagline: 'A winding walk through palms and water.',
      commentary:
        'The garden is the green thread connecting the resort, shaded by coconut palms and flowering beds. Follow the stone promenade past the tiered fountain to the Pergola lounge for a quiet pause.',
      summary:
        'A landscaped promenade linking the resort: a tiered garden fountain, flowering beds, shaded benches and a timber pergola lounge.',
      description:
        'Shaded by coconut palms and broadleaf shade trees, the Tropical Garden is the green thread that ties Algorithm Oasis together. The stone promenade leads north from the Grand Reception, past a tiered fountain on a circular garden plaza, to the Pergola lounge — a timber deck with deep seating, lantern light and views back over the water.',
      highlights: [
        'Tiered garden fountain with animated water jets',
        'Landscaped promenade, circular plaza and pergola deck',
        'Coconut palms, banana plants and flowering beds',
        'Shaded teak benches along the walk',
        'The Pergola lounge — a quiet outdoor retreat',
      ],
      facts: [
        { label: 'Best time', value: 'Early morning & sunset' },
        { label: 'Promenade', value: 'Reception to Pergola' },
        { label: 'Fountain', value: 'Tiered, animated jets' },
        { label: 'Seating', value: 'Benches & pergola lounge' },
      ],
      view: { x: 0, z: -2.0, yaw: 0, pitch: 0.02 },
      marker: { x: 3.8, y: 2.8, z: -10.5 },
      image: 'assets/images/facility-garden.jpg',
    },

    dining: {
      id: 'dining',
      order: 4,
      name: 'The Canopy Restaurant & Dining',
      shortName: 'Restaurant',
      kicker: 'Dining & Bar',
      tagline: 'Island flavours beneath a thatched canopy.',
      commentary:
        'The Canopy is our open-air dining room, with a broad thatched roof, dressed teak tables and a show kitchen behind the serving counter. Hanging lanterns make it just as inviting after sunset.',
      summary:
        'An open-air tropical restaurant with a thatched pavilion, candlelit dining tables, a service bar and a show kitchen.',
      description:
        'The Canopy is Algorithm Oasis’s open-air dining room. Guests gather beneath a broad thatched roof on teak tables surrounded by timber screens and flowering planters. A long serving counter looks onto the show kitchen, while the adjoining bar pours fresh juices by day and signature cocktails at sunset. Soft lantern light turns the pavilion into an intimate evening venue.',
      highlights: [
        'Open-air thatched pavilion with timber colonnade',
        'Six dressed dining tables with teak chairs',
        'Serving counter, display shelves and show kitchen',
        'Canopy bar with stools and bottle display',
        'Hanging lanterns and private garden outlook',
      ],
      facts: [
        { label: 'Breakfast', value: '07:00 – 10:30' },
        { label: 'Lunch', value: '12:00 – 15:00' },
        { label: 'Dinner', value: '18:00 – 22:30' },
        { label: 'Cuisine', value: 'Island & wood-fired' },
      ],
      view: { x: -29, z: 18.5, yaw: 0, pitch: 0.11 },
      marker: { x: -33.5, y: 2.7, z: 13.4 },
      image: 'assets/images/facility-dining.jpg',
    },

    villas: {
      id: 'villas',
      order: 5,
      name: 'Luxury Villas & Accommodation',
      shortName: 'Luxury Villas',
      kicker: 'Private Stays',
      tagline: 'Your own quiet corner of the oasis.',
      commentary:
        'Two distinct villas line this secluded walk: the thatched Garden Villa, with a private walled garden and plunge pool to its west, and the two-level Lagoon Villa, whose path leads on to a timber deck over its own lagoon. Try either timber-and-glass door to step inside.',
      summary:
        'Two distinct private villas — the thatched Garden Villa with its own plunge pool, and the two-level Lagoon Villa with a lagoon deck — with verandas, balconies and refined interiors.',
      description:
        'Set along a secluded northern garden walk, the accommodation pairs tropical craft with modern comfort. The single-storey Garden Villa opens onto a shaded veranda beneath a thatched roof; stepping stones lead to its screened private garden, with a stone plunge pool, sun loungers and a pergola daybed. The Lagoon Villa rises two levels with a private upper balcony and deep teal roof, and its planted path continues to a timber deck with loungers over a reed-fringed lagoon. Both feature visible living and sleeping areas, timber decks, landscaped surrounds and interactive entrance doors that let you step inside.',
      highlights: [
        'Garden Villa: thatched roof, veranda and a private plunge pool garden',
        'Lagoon Villa: two levels, an upper balcony and a lagoon deck',
        'Visible interiors with king beds, lounges and warm lighting',
        'Interactive timber-and-glass entrance doors',
        'Private planted gardens and quiet lantern-lit walkway',
      ],
      facts: [
        { label: 'Villas', value: 'Garden & Lagoon' },
        { label: 'Check-in', value: 'From 14:00' },
        { label: 'Check-out', value: 'Until 12:00' },
        { label: 'Included', value: 'Concierge & breakfast' },
      ],
      get view() {
        // On a narrow screen, frame the Lagoon facade and shared marker together.
        return window.matchMedia('(orientation: portrait)').matches
          ? { x: -16.75, z: -37.2, yaw: -0.475, pitch: 0.12 }
          : { x: -16.3, z: -39.8, yaw: 0.015, pitch: 0.13 };
      },
      entrances: {
        garden: { x: -29.5, z: -55.2, yaw: 0, pitch: 0.12 },
        lagoon: { x: -3, z: -54.2, yaw: 0, pitch: 0.18 },
      },
      marker: { x: -12.8, y: 4.15, z: -56.9 },
      image: 'assets/images/facility-villas.jpg',
    },

    conference: {
      id: 'conference',
      order: 6,
      name: 'Conference & Events Centre',
      shortName: 'Conference Centre',
      kicker: 'Meetings & Events',
      tagline: 'Where fresh ideas meet the garden.',
      commentary:
        'Designed for focused gatherings, this glass-fronted pavilion opens from a welcome foyer into a hall of 32 seats facing a raised stage and presentation screen. Garden receptions spill onto the forecourt outside.',
      summary:
        'A modern glass-fronted events pavilion with a welcome foyer, tiered conference seating and a wide presentation screen.',
      description:
        'The Conference & Events Centre is designed for focused gatherings in a tropical setting. A sheltered entrance canopy opens onto a glazed welcome foyer with a reception desk, from which wide doors lead into the main hall. Rows of teak-and-teal chairs face a raised stage and presentation screen, with garden receptions available on the forecourt outside.',
      highlights: [
        'Glazed lobby with host desk and lounge corner',
        'Main hall with 32 conference seats in four rows',
        'Raised stage, lectern and presentation screen',
        'Deep roof canopy and timber entrance colonnade',
        'Events forecourt linked to the pool promenade',
      ],
      facts: [
        { label: 'Capacity', value: '32 delegates' },
        { label: 'Screen', value: 'Wide presentation display' },
        { label: 'Catering', value: 'From The Canopy' },
        { label: 'Setting', value: 'Garden forecourt' },
      ],
      view: { x: 38, z: -17.0, yaw: 0, pitch: 0.1 },
      marker: { x: 33.5, y: 2.8, z: -25.8 },
      image: 'assets/images/facility-conference.jpg',
    },

    fitness: {
      id: 'fitness',
      order: 7,
      name: 'Fitness & Wellness Centre',
      shortName: 'Fitness Centre',
      kicker: 'Training & Wellness',
      tagline: 'Movement in balance with nature.',
      commentary:
        'Our final stop pairs a glass-walled gym with a calm wellness garden. Cardio machines, spin bikes and free weights sit beside a welcome desk, with a reflecting basin outside for stretching and rest.',
      summary:
        'A glass-walled tropical gym with treadmills, spin bikes, free weights, a welcome desk and a quiet wellness garden.',
      description:
        'The Fitness & Wellness Centre brings open-air resort calm to an active routine. Through the glazed frontage you can see the cardio deck of treadmills and spin bikes, a strength zone with dumbbell racks and a weight bench, and a welcome desk stocked with towels and chilled water. Outside, a lantern-lit wellness garden with a reflecting basin offers space to stretch and unwind.',
      highlights: [
        'Four treadmills and three spin bikes with consoles',
        'Dumbbell racks, weight bench and training mats',
        'Welcome desk, towels and chilled water station',
        'Mirrored strength wall and timber roof structure',
        'Wellness garden with a reflecting water basin',
      ],
      facts: [
        { label: 'Hours', value: 'Daily 06:00 – 22:00' },
        { label: 'Cardio', value: 'Treadmills & spin bikes' },
        { label: 'Strength', value: 'Dumbbells & bench' },
        { label: 'Wellness', value: 'Garden & stretching' },
      ],
      view: { x: -35.5, z: -21.0, yaw: 0.04, pitch: 0.09 },
      marker: { x: -39.0, y: 2.7, z: -27.8 },
      image: 'assets/images/facility-fitness.jpg',
    },
  };

  // Order used by the HUD facility menu and the guided tour.
  const TOUR_ORDER = ['reception', 'pool', 'garden', 'dining', 'villas', 'conference', 'fitness'];

  R.facilities = FACILITIES;
  R.tourOrder = TOUR_ORDER;
  R.getFacility = function (id) {
    return FACILITIES[id] || null;
  };
  R.facilityList = function () {
    return TOUR_ORDER.map((id) => FACILITIES[id]).filter(Boolean);
  };
})();

// The five business types of the site and of sign-up: names, icons, what customers ask, what the agent does and what the team gets.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).industries = make(); })(typeof self !== 'undefined' ? self : this, function () {
  return {
    clinic: { key: 'clinic', label: 'Clinic', outcome: 'More appointments, fewer missed enquiries', icon: 'heart',
      problem: 'Patients write in the evening and book with whoever answers first.', does: ['Answers prices and opening hours', 'Offers only free times and books them', 'Sends health questions to a person, always'],
      asks: ['What does a checkup cost?', 'Is there a free time tomorrow morning?', 'Are you open on Saturday?'],
      gets: ['A booking in the calendar', 'The name and phone number of the patient', 'A note when a health question needs a person'] },
    restaurant: { key: 'restaurant', label: 'Restaurant', outcome: 'More table bookings and more orders', icon: 'cup',
      problem: 'The phone rings at the busiest hour and nobody can pick it up.', does: ['Books tables by day, time and group size', 'Takes delivery orders with address and total', 'Answers menu, hours and parking questions'],
      asks: ['Is there a table for 4 tonight?', 'Do you have vegetarian food?', 'Do you deliver to my street?'],
      gets: ['A table booking with the group size', 'A delivery order with address and total', 'An invoice for each order'] },
    salon: { key: 'salon', label: 'Salon', outcome: 'Empty slots get filled', icon: 'scissors',
      problem: 'Hands are busy with a client while new clients wait for a reply.', does: ['Shares prices and free times', 'Books the slot and avoids double booking', 'Reminds the team to invite regulars back'],
      asks: ['What does a haircut cost?', 'Can I come on Friday afternoon?', 'Where is the salon?'],
      gets: ['A booking that blocks the time', 'The contact with past visits and notes', 'A follow-up task when a lead goes quiet'] },
    automobile: { key: 'automobile', label: 'Automobile', outcome: 'Faster lead reply, more test drives', icon: 'car',
      problem: 'Buyers write to five dealers. The first good answer gets the visit.', does: ['Replies in seconds, day and night', 'Books services and test drives', 'Saves name, phone and the car they want'],
      asks: ['Is this car still available?', 'Can I book a test drive?', 'What does a full service cost?'],
      gets: ['A new lead with phone number and wish', 'A booking for the visit or test drive', 'The full chat, so nobody asks twice'] },
    ecommerce: { key: 'ecommerce', label: 'Ecommerce', outcome: 'More orders, cash on delivery confirmed', icon: 'bag',
      problem: 'Price questions pile up in the inbox, and some cash on delivery orders are not real.', does: ['Answers price and delivery questions', 'Takes the full order with address', 'Asks for a clear YES before cash on delivery'],
      asks: ['What is the price today?', 'How much is the delivery?', 'Can I pay when it arrives?'],
      gets: ['A confirmed order with address', 'An invoice for the order', 'A warning when past orders look risky'] }
  };
});

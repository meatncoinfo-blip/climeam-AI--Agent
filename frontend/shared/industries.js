// Sample businesses for the demo chats and for a quick start. All names, prices and addresses are made up.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).industries = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const week = (open, close, off) => Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, (off || []).includes(d) ? null : [open, close]]));
  const service = (name, price, durationMinutes, description) => ({ name, price, kind: 'service', durationMinutes, description });
  const product = (name, price, unit, description) => ({ name, price, unit, kind: 'product', description });
  return {
    clinic: { key: 'clinic', label: 'Clinic', outcome: 'More appointments, fewer missed enquiries', icon: 'heart',
      problem: 'Patients write in the evening and book with whoever answers first.', does: ['Answers prices and opening hours', 'Offers only free times and books them', 'Sends health questions to a person, always'],
      industry: 'clinic', name: 'Smile Dental Clinic', currency: 'USD', timezone: 'UTC', healthRules: true, slotMinutes: 30, slotCapacity: 1, address: '12 Bright Street, near Central Station', phone: '+1 555 010 0110',
      greeting: 'Hello, welcome to Smile Dental Clinic. I am the clinic\'s AI assistant. I can help with prices, opening hours and appointments.', hours: week('09:00', '18:00', ['sun']), payment: 'You can pay by card or cash.', delivery: '',
      products: [service('Dental checkup', 49, 30), service('Teeth cleaning', 89, 45, 'It takes about 45 minutes.'), service('Teeth whitening', 249, 60), service('Filling', 120, 45, 'The exact price is confirmed after a checkup.')],
      faqs: [{ q: 'Is there parking', a: 'Yes. Free parking is behind the clinic.' }, { q: 'Do you treat children', a: 'Yes, we see children from age 3.' }],
      quick: ['How much is teeth cleaning?', 'Book a checkup tomorrow 10 am', 'Are you open on Saturday?', 'I have tooth pain'] },
    restaurant: { key: 'restaurant', label: 'Restaurant', outcome: 'More table bookings and more orders', icon: 'cup',
      problem: 'The phone rings at the busiest hour and nobody can pick it up.', does: ['Books tables by day, time and group size', 'Takes delivery orders with address and total', 'Answers menu, hours and parking questions'],
      industry: 'restaurant', name: 'Harbour Table', currency: 'USD', timezone: 'UTC', slotMinutes: 60, slotCapacity: 8, address: '4 Quay Road, by the old harbour', phone: '+1 555 010 0120',
      greeting: 'Hello, welcome to Harbour Table. I am the restaurant\'s AI assistant. I can book a table, share the menu or take a delivery order.', hours: week('12:00', '22:00', ['mon']), payment: 'You can pay by card or cash.', delivery: 'We deliver within 5 km. Delivery is $4, and free over $50.', deliveryFee: 4, freeDeliveryOver: 50,
      products: [product('Grilled sea bass', 24), product('Seafood pasta', 19), product('Garden salad', 9), product('Lemon tart', 8)],
      faqs: [{ q: 'Do you have vegetarian food', a: 'Yes. The garden salad and the vegetable pasta are vegetarian.' }, { q: 'Do you host private parties', a: 'Yes, for groups up to 40 people. Leave a phone number and the team will call with options.' }],
      quick: ['Table for 4 tomorrow 7 pm', 'Show me the menu', 'I want to order seafood pasta', 'Do you have vegetarian food?'] },
    salon: { key: 'salon', label: 'Salon', outcome: 'Empty slots get filled', icon: 'scissors',
      problem: 'Hands are busy with a client while new clients wait for a reply.', does: ['Shares prices and free times', 'Books the slot and avoids double booking', 'Reminds the team to invite regulars back'],
      industry: 'salon', name: 'Bright Salon', currency: 'USD', timezone: 'UTC', slotMinutes: 45, slotCapacity: 2, address: '88 Market Lane', phone: '+1 555 010 0130',
      greeting: 'Hello, welcome to Bright Salon. I am the salon\'s AI assistant. I can share prices and book your visit.', hours: week('10:00', '19:00', ['sun']), payment: 'You can pay by card or cash.', delivery: '',
      products: [service('Haircut and styling', 45, 45), service('Hair colour', 95, 90, 'A short patch test is needed 48 hours before.'), service('Manicure', 30, 45), service('Bridal package', 350, 180)],
      faqs: [{ q: 'Do I need a patch test', a: 'Yes, for hair colour. Please visit 48 hours before. It takes 5 minutes.' }, { q: 'Can I reschedule', a: 'Yes, up to 24 hours before your visit.' }],
      quick: ['Haircut price?', 'Book hair colour on Friday', 'Do I need a patch test?', 'Where are you?'] },
    automobile: { key: 'automobile', label: 'Automobile', outcome: 'Faster lead reply, more test drives', icon: 'car',
      problem: 'Buyers write to five dealers. The first good answer gets the visit.', does: ['Replies in seconds, day and night', 'Books services and test drives', 'Saves name, phone and the car they want'],
      industry: 'automobile', name: 'Northside Auto Care', currency: 'USD', timezone: 'UTC', slotMinutes: 60, slotCapacity: 2, address: '210 Ring Road North', phone: '+1 555 010 0140',
      greeting: 'Hello, welcome to Northside Auto Care. I am the garage\'s AI assistant. I can share service prices, book your car in or arrange a test drive.', hours: week('08:00', '18:00', ['sun']), payment: 'You can pay by card, cash or bank transfer.', delivery: '',
      products: [service('Full service', 180, 120), service('Oil change', 60, 30), service('Brake check', 35, 30, 'The check is free if we do the repair.'), service('Test drive', 0, 45)],
      faqs: [{ q: 'Do you give a courtesy car', a: 'Yes, for jobs longer than one day. Please ask when you book.' }, { q: 'How long is the repair warranty', a: 'Repairs have a 12-month warranty.' }],
      quick: ['How much is a full service?', 'Book a test drive tomorrow', 'Do you give a courtesy car?', 'Oil change price'] },
    ecommerce: { key: 'ecommerce', label: 'Ecommerce', outcome: 'More orders, cash on delivery confirmed', icon: 'bag',
      problem: 'Price questions pile up in the inbox, and some cash on delivery orders are not real.', does: ['Answers price and delivery questions', 'Takes the full order with address', 'Asks for a clear YES before cash on delivery'],
      industry: 'ecommerce', name: 'Meat & Co. sample shop', currency: 'BDT', timezone: 'Asia/Dhaka', slotMinutes: 60, slotCapacity: 20, address: 'Uttara, Dhaka', phone: '+880 1700 000000',
      greeting: 'Hello, welcome to the Meat & Co. sample shop. I am the shop\'s AI assistant. I can share prices and take your order.', hours: week('09:00', '21:00'), payment: 'You can pay with cash on delivery.', delivery: 'Delivery inside Uttara is ৳60, and free on orders over ৳1,500. Regular delivery is next day.', deliveryFee: 60, freeDeliveryOver: 1500,
      products: [product('Premium beef', 850, 'kg', 'Fresh, cut the way you like.'), product('Chicken breast', 420, 'kg'), product('Mutton', 1150, 'kg', 'Cut and cleaned, ready to cook.'), product('Fresh fish', 550, 'kg')],
      faqs: [{ q: 'Is the meat fresh', a: 'Yes. It is cut on the day of delivery and kept cold on the way.' }, { q: 'Can I choose the cut', a: 'Yes. Tell us curry cut, steak or mince when you order.' }],
      quick: ['Beef price?', 'I want to order 2 kg premium beef', 'Delivery charge?', 'Is the meat fresh?'] }
  };
});

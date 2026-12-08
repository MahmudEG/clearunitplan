// Scores each kind of moving service against a calculator result and three quick answers.
// Everything runs in the browser. Nothing here is sent anywhere.
//
// Lead days are typical booking times used only to rank options. They are assumptions,
// shown to the visitor as "usually", and never presented as a provider's promise.
export const SERVICES = [
  {id:'car-trips', name:'Your own car trips', plans:['car'], goals:['move-out', 'switch-storage'], cost:1, leadDays:0, help:false, longDistance:false,
    what:'Move everything yourself in several trips.', next:{href:'/guides/truck-or-car/', label:'Plan the trips'}},
  {id:'truck-rental', name:'Rental truck', category:'truck-rental', plans:['truck', 'later'], goals:['move-out', 'switch-storage'], cost:2, leadDays:1, help:false, longDistance:true,
    what:'Load everything in one day and drive it yourself.', next:{href:'/resources/truck-cost-worksheet/', label:'Price a truck'}},
  {id:'moving-help', name:'Hourly lifting help', category:'moving-help', plans:['car', 'truck', 'later'], goals:['move-out', 'switch-storage'], cost:3, leadDays:2, help:true, longDistance:false,
    what:'Hire people by the hour to load or unload your truck or car.', next:{href:'/find-services/#check-reviews', label:'Check helpers'}},
  {id:'full-service', name:'Full-service movers', plans:['truck', 'later'], goals:['move-out', 'switch-storage'], cost:5, leadDays:7, help:true, longDistance:true,
    what:'A crew packs, loads, drives and unloads for you.', next:{href:'/find-services/#check-reviews', label:'Compare movers'}},
  {id:'container', name:'Moving container', category:'containers', plans:['truck', 'later'], goals:['move-out'], cost:4, leadDays:5, help:false, longDistance:true,
    what:'A container is delivered, you load it, and it is shipped for you.', next:{href:'/find-services/#compare-services', label:'Compare containers'}},
  {id:'junk-removal', name:'Junk removal', category:'junk-removal', plans:['car', 'truck', 'later'], goals:['clear-unit'], cost:3, leadDays:1, help:true, longDistance:false,
    what:'A crew takes away items you do not want to keep.', next:{href:'/resources/move-out-checklist/', label:'Plan the clear out'}},
  {id:'cheaper-storage', name:'A cheaper storage unit', category:'cheaper-storage', plans:['later'], goals:['switch-storage'], cost:2, leadDays:1, help:false, longDistance:false,
    what:'Move to a unit with a lower total monthly cost.', next:{href:'/resources/facility-message/', label:'Ask for final amounts'}}
];

export const PLAN_KEYS = {'Car trips':'car', 'Rental truck':'truck', 'Move later':'later'};
const DAY = 86400000;
const days = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY);

// Turn a calculator comparison into the facts the score needs.
export function matchContext(comparison, today) {
  const best = comparison.options.find(option => option.totalCents === comparison.best);
  return {plan:PLAN_KEYS[best.name] ?? 'truck', planName:best.name, finish:best.finish, daysLeft:Math.max(0, days(today, best.finish))};
}

export function scoreService(service, {plan, daysLeft, help = 'unsure', distance = 'local', goal = 'move-out'}) {
  const reasons = [];
  const add = (points, max, ok, text) => { reasons.push({ok, text}); return Math.min(points, max); };
  let score = 0;
  // Plan fit, 30 points: does it carry out the cheapest plan?
  score += service.plans.includes(plan)
    ? add(30, 30, true, plan === 'later' ? 'Works for a later move' : 'Carries out your cheapest plan')
    : add(5, 30, false, 'Does not match your cheapest plan');
  // Goal, 15 points.
  score += service.goals.includes(goal) ? add(15, 15, true, 'Fits what you want to do') : add(0, 15, false, 'Not made for what you want to do');
  // Timing, 20 points: can it usually be booked before the finish date?
  if (service.leadDays <= daysLeft) score += add(20, 20, true, daysLeft === 0 ? 'Can start today' : `Usually bookable within your ${daysLeft} day${daysLeft === 1 ? '' : 's'}`);
  else if (service.leadDays - daysLeft <= 2) score += add(10, 20, false, 'Booking in time may be tight');
  else score += add(0, 20, false, `Often needs about ${service.leadDays} days to book`);
  // Help, 15 points.
  if (help === 'yes') score += service.help ? add(15, 15, true, 'Includes lifting help') : add(3, 15, false, 'You would still need lifting help');
  else if (help === 'no') score += service.help ? add(8, 15, false, 'Includes help you may not need') : add(15, 15, true, 'No paying for help you do not need');
  else score += add(10, 15, service.help, service.help ? 'Includes lifting help' : 'You can add help separately');
  // Distance, 10 points.
  if (distance === 'long') score += service.longDistance ? add(10, 10, true, 'Suits a long-distance move') : add(0, 10, false, 'Not suited to long distance');
  else score += add(service.id === 'container' ? 6 : 10, 10, service.id !== 'container', service.id === 'container' ? 'Often more than a local move needs' : 'Fine for a local move');
  // Cost level, 10 points: cheaper kinds of service score higher.
  const costPoints = [0, 10, 9, 7, 5, 3][service.cost];
  score += add(costPoints, 10, service.cost <= 2, service.cost <= 2 ? 'Usually one of the cheaper options' : service.cost >= 5 ? 'Usually the most expensive option' : 'Usually mid-priced');
  return {score:Math.max(0, Math.min(100, Math.round(score))), reasons};
}

export const matchLabel = score => score >= 80 ? 'Strong match' : score >= 60 ? 'Good match' : score >= 40 ? 'Possible match' : 'Weak match';

// Ranked services, each with the approved providers in its category.
export function rankServices(context, answers, providers = []) {
  return SERVICES.map(service => {
    const {score, reasons} = scoreService(service, {...context, ...answers});
    return {...service, score, label:matchLabel(score), reasons, providers:providers.filter(provider => service.category && provider.category === service.category)};
  }).sort((a, b) => b.score - a.score || a.cost - b.cost);
}

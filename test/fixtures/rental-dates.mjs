// The price fixtures use the weekdays and seasons of 2027. Keep booked dates in the future.
let year = new Date().getUTCFullYear() + 1;
while (new Date(Date.UTC(year, 0, 1)).getUTCDay() !== 5 || new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1) year++;
export const rentalYear = year;

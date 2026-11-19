// Only leads under these References are counted in the Sales analytics: the ones a Leads -> ATS feed writes.
// Hand-entered or old References (Sales team, AU University, LinkedIn, Naukri ...) stay out. Orbit AU Website is the Marketing website form feed, so it is counted.
// Used by api/sales-board.js and by the Sales analytics screen.
export const COUNTED_REFERENCES = ['Migration Leads', 'Marketing Leads', 'Website Leads', 'Scania Leads', 'Toyota Leads', 'Organic Leads Migration', 'Marketing Organic Leads', 'Orbit AU Website'];

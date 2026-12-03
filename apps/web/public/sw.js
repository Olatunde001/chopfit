self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? { title: 'ChopFit', body: 'Your plan is ready.' };
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body }));
});

export function triggerReportPrint(setPrintActive: (active: boolean) => void) {
  document.body.classList.add('printing-custom-report');
  setPrintActive(true);

  const cleanup = () => {
    document.body.classList.remove('printing-custom-report');
    setPrintActive(false);
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
    });
  });
}

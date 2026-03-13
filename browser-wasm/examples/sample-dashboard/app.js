const salesData = [
  { id: 1, categoria: 'Software', valor: 1200.50, data: '2026-03-01', status: 'Pago' },
  { id: 2, categoria: 'Hardware', valor: 850.00, data: '2026-03-02', status: 'Pendente' },
  { id: 3, categoria: 'Serviços', valor: 640.75, data: '2026-03-03', status: 'Pago' },
  { id: 4, categoria: 'Software', valor: 980.20, data: '2026-03-04', status: 'Pago' },
  { id: 5, categoria: 'Consultoria', valor: 1500.00, data: '2026-03-05', status: 'Pendente' },
  { id: 6, categoria: 'Hardware', valor: 430.40, data: '2026-03-06', status: 'Pago' },
  { id: 7, categoria: 'Serviços', valor: 720.10, data: '2026-03-07', status: 'Pago' },
  { id: 8, categoria: 'Consultoria', valor: 1100.00, data: '2026-03-08', status: 'Pago' }
];

function formatCurrency(value) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function renderDashboard(data) {
  const totalRevenue = data.reduce((sum, item) => sum + item.valor, 0);
  const paidOrders = data.filter(item => item.status === 'Pago').length;
  const pendingOrders = data.filter(item => item.status === 'Pendente').length;
  const averageTicket = data.length ? totalRevenue / data.length : 0;

  document.getElementById('totalRevenue').textContent = formatCurrency(totalRevenue);
  document.getElementById('paidOrders').textContent = paidOrders;
  document.getElementById('pendingOrders').textContent = pendingOrders;
  document.getElementById('averageTicket').textContent = formatCurrency(averageTicket);

  const tbody = document.getElementById('salesTableBody');
  tbody.innerHTML = '';

  data.forEach(item => {
    const tr = document.createElement('tr');
    const statusClass = item.status.toLowerCase() === 'pago' ? 'status-pago' : 'status-pendente';

    tr.innerHTML = `
      <td>${item.id}</td>
      <td>${item.categoria}</td>
      <td>${formatCurrency(item.valor)}</td>
      <td>${item.data}</td>
      <td class="${statusClass}">${item.status}</td>
    `;

    tbody.appendChild(tr);
  });
}

document.getElementById('refreshBtn').addEventListener('click', () => {
  renderDashboard(salesData);
});

renderDashboard(salesData);

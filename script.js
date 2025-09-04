/* global Chart */
document.addEventListener("DOMContentLoaded", () => {
  const pesoInicialEl = document.getElementById("pesoInicial");
  const pesoAtualEl   = document.getElementById("pesoAtual");
  const pesoPerdidoEl = document.getElementById("pesoPerdido");
  const diasDietaEl   = document.getElementById("diasDieta");
  const erroEl        = document.getElementById("erro");

  const btnUpload = document.getElementById("btnUpload");
  const fileInput = document.getElementById("fileInput");
  const fileName  = document.getElementById("fileName");

  // registra o plugin de anotação
  Chart.register(window['chartjs-plugin-annotation']);

  let chart; // para reaproveitar ao carregar novo arquivo

  btnUpload.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", handleFile);

  function handleFile() {
    const f = fileInput.files?.[0];
    if (!f) return;
    fileName.textContent = f.name;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        const rows = parseCSV(text);
        if (rows.length === 0) throw new Error("CSV vazio ou inválido. Esperado cabeçalho 'data,peso' e linhas de dados.");
        render(rows);
      } catch (e) {
        showError(e);
      }
    };
    reader.onerror = () => showError(new Error("Falha ao ler o arquivo."));
    reader.readAsText(f, "utf-8");
  }

  function showError(err) {
    console.error(err);
    erroEl.textContent = `Erro: ${err.message}`;
    erroEl.classList.remove("hidden");
  }
  function clearError() {
    erroEl.textContent = "";
    erroEl.classList.add("hidden");
  }

  // Parse CSV (suporta ; ou , e datas DD/MM/AAAA ou AAAA-MM-DD)
  function parseCSV(csv) {
    const lines = csv.trim().split(/\r?\n/);
    if (lines.length < 2) return [];

    const header = lines[0].toLowerCase();
    const delim = header.includes(";") ? ";" : ",";

    const headers = header.split(delim).map(h => h.trim().replace(/^"|"$/g, ""));
    const idxData = headers.findIndex(h => h.includes("data"));
    const idxPeso = headers.findIndex(h => h.includes("peso"));
    if (idxData === -1 || idxPeso === -1) throw new Error("Cabeçalho deve conter 'data' e 'peso'.");

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      const parts = raw.split(delim).map(s => s.trim().replace(/^"|"$/g, ""));
      const d = parts[idxData];
      const p = parts[idxPeso];
      rows.push({ data: d, peso: p });
    }
    return rows;
  }

  // Normaliza datas em ISO e pesos em número; ordena por data
  function normalizeRows(rows) {
    const datas = [];
    const pesos = [];

    for (const r of rows) {
      let iso = toISO(r.data);
      const peso = Number(String(r.peso).replace(",", "."));
      if (Number.isNaN(peso)) throw new Error(`Peso inválido: ${r.peso}`);
      datas.push(iso);
      pesos.push(peso);
    }

    const zipped = datas.map((d,i)=>({d,p:pesos[i]})).sort((a,b)=> a.d.localeCompare(b.d));
    return {
      labels: zipped.map(z => z.d),
      values: zipped.map(z => z.p)
    };
  }

  function toISO(d) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(d)) {
      const [dd, mm, yyyy] = d.split("/");
      return `${yyyy}-${mm}-${dd}`;
    }
    const t = new Date(d);
    if (Number.isNaN(t.getTime())) throw new Error(`Data inválida: ${d}`);
    return `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}-${String(t.getDate()).padStart(2,"0")}`;
  }

  function fmtKg(n) { return `${Number(n).toFixed(1)} kg`; }
  function fmtDataBR(iso) {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("pt-BR", { year: "numeric", month: "2-digit", day: "2-digit" });
  }

  function render(rows) {
    clearError();

    const { labels, values } = normalizeRows(rows);
    if (labels.length === 0) throw new Error("Nenhuma linha válida encontrada.");
    if (labels.length !== values.length) throw new Error("Dados inconsistentes.");

    // Estatísticas
    const pesoInicial = values[0];
    const pesoAtual   = values[values.length - 1];
    const delta       = pesoInicial - pesoAtual;
    const inicio      = new Date(labels[0]);
    const fim         = new Date(labels[labels.length - 1]);
    const dias        = Math.floor((fim - inicio) / (1000*60*60*24)) + 1;

    pesoInicialEl.textContent = fmtKg(pesoInicial);
    pesoAtualEl.textContent   = fmtKg(pesoAtual);
    pesoPerdidoEl.textContent = `${delta >= 0 ? "-" : "+"}${fmtKg(Math.abs(delta))}`;
    diasDietaEl.textContent   = `${dias} dia${dias>1?'s':''}`;

    // prepara gradiente
    const canvas = document.getElementById("pesoChart");
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, "rgba(125, 211, 252, 0.45)");
    gradient.addColorStop(1, "rgba(125, 211, 252, 0.05)");

    // destrói gráfico anterior (se houver)
    if (chart) {
      chart.destroy();
    }

    chart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: "Peso (kg)",
          data: values,
          borderColor: "#7dd3fc",
          backgroundColor: gradient,
          borderWidth: 3,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: "#22d3ee",
          pointBorderColor: "#0ea5b7",
          tension: 0.35,
        }]
      },
      options: {
        maintainAspectRatio: false,
        responsive: true,
        animation: { duration: 700, easing: "easeOutQuart" },
        plugins: {
          legend: {
            labels: { color: "#dbeafe" }
          },
          tooltip: {
            callbacks: {
              title: items => fmtDataBR(items[0].label),
              label: ctx => ` ${fmtKg(ctx.parsed.y)}`
            }
          },
          annotation: {
            annotations: {
              inicio: {
                type: "line",
                xMin: labels[0],
                xMax: labels[0],
                borderColor: "#34d399",
                borderWidth: 2,
                borderDash: [4,4],
                label: {
                  display: true,
                  content: "Início da dieta",
                  color: "#d1fae5",
                  backgroundColor: "rgba(52,211,153,0.15)",
                  position: "start",
                  yAdjust: 12
                }
              }
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: "#a5b4fc",
              callback: (val, idx) => {
                const iso = labels[idx];
                if (!iso) return "";
                const d = new Date(iso + "T00:00:00");
                return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
              }
            },
            grid: { color: "rgba(255,255,255,0.06)" },
            title: { display: true, text: "Data", color: "#9fb0c2", padding: 8 }
          },
          y: {
            ticks: { color: "#a5b4fc" },
            grid: { color: "rgba(255,255,255,0.06)" },
            title: { display: true, text: "Peso (kg)", color: "#9fb0c2", padding: 8 }
          }
        }
      }
    });
  }
});

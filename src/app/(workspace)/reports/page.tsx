import { Title } from "@/components/shared";
export default function Reports() {
  return (
    <>
      <Title
        title="Reports"
        sub="Export firm records for review and working papers."
      />
      <div className="grid2">
        <section className="panel">
          <h2>Cycle status</h2>
          <form className="form" action="/api/download/cycles">
            <label>
              Due from
              <input type="date" name="from" required />
            </label>
            <label>
              Due through
              <input type="date" name="to" required />
            </label>
            <button>Download CSV</button>
          </form>
        </section>
        <section className="panel">
          <h2>Approved extractions</h2>
          <div className="tabs">
            <a href="/api/download/extractions">Download CSV</a>
            <a href="/api/download/extractions?format=xlsx">Download Excel</a>
          </div>
        </section>
      </div>
    </>
  );
}

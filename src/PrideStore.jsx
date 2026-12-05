import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  MARKET_API,
  TYPES,
  marketRequest
} from './prideMarketUtils';

import {
  MarketLoading,
  MarketPager,
  MarketItemCard,
  MarketVendorCard,
  MarketItemDialog
} from './PrideMarketShared';

import PrideMarketScene from './PrideMarketScene';

import './PrideMarket.css';
import './PrideStoreDesign.css';

const EMPTY_FILTERS = {
  q: '',
  state: '',
  city: '',
  category: '',
  listing_type: '',
  sort: 'newest',
  featured: false
};

export default function PrideStore({
  apiBase = MARKET_API,
  topOffset = 88
}) {
  return (
    <main
      className="pmk pmk-store"
      style={{
        '--pmk-top':
          typeof topOffset === 'number'
            ? `${topOffset}px`
            : topOffset
      }}
    >
      <MarketBrowser apiBase={apiBase} />
    </main>
  );
}

export function MarketBrowser({
  apiBase = MARKET_API,
  prideId,
  centerName
}) {
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [section, setSection] = useState('all');

  const [pages, setPages] = useState({
    items: 1,
    vendors: 1
  });

  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  const opener = useRef(null);
  const browseRef = useRef(null);

  const scoped = prideId != null;

  const params = new URLSearchParams({
    section,
    per_page: '12',
    item_page: String(pages.items),
    vendor_page: String(pages.vendors)
  });

  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, String(value));
  });

  if (scoped) {
    params.set('pride_id', String(prideId));
  }

  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError('');

    marketRequest(
      apiBase,
      `/api/pride-store/public?${query}`,
      { signal: controller.signal }
    )
      .then(data => {
        if (
          !Array.isArray(data.items) ||
          !Array.isArray(data.vendors) ||
          !data.pagination
        ) {
          throw new Error(
            'The store returned an unexpected response.'
          );
        }

        if (!controller.signal.aborted) {
          setResult(data);
        }
      })
      .catch(e => {
        if (!controller.signal.aborted) {
          setError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [apiBase, query, revision]);

  function scrollToMarket() {
    browseRef.current?.scrollIntoView({
      behavior: window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches
        ? 'auto'
        : 'smooth',
      block: 'start'
    });
  }

  function apply(e) {
    e.preventDefault();

    setSelected(null);

    setFilters({
      ...draft,
      listing_type:
        section === 'vendors'
          ? ''
          : draft.listing_type
    });

    setPages({
      items: 1,
      vendors: 1
    });
  }

  function changeSection(value) {
    setSection(value);

    setPages({
      items: 1,
      vendors: 1
    });

    if (value === 'vendors') {
      setDraft(p => ({
        ...p,
        listing_type: ''
      }));

      setFilters(p => ({
        ...p,
        listing_type: ''
      }));
    }
  }

  function reset() {
    setDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);

    setPages({
      items: 1,
      vendors: 1
    });

    setSection('all');
  }

  return (
    <div className="pmk-browser">

      {/* ── Animated Pride marketplace ── */}

      <header
        className={`pmk-hero pmk-story-hero ${
          scoped ? 'pmk-hero-compact' : ''
        }`}
      >
        <div className="pmk-hero-copy">

          <span className="pmk-eyebrow">
            {scoped
              ? centerName || 'Your Pride community'
              : 'Encorbit • The community marketplace'}
          </span>

          <h1>
            {scoped ? 'Pride Market' : 'The Pride Store'}

            <span>
              Little finds. <em>Big pride.</em>
            </span>
          </h1>

          <p>
            Discover treasures, meet local makers and
            celebrate the beautiful community we share.
            There's a little something for everyone.
          </p>

          <button
            type="button"
            className="pmk-shop-cta"
            onClick={scrollToMarket}
          >
            Shop with Pride
            <span aria-hidden="true">→</span>
          </button>

          <div className="pmk-hero-tags">
            <span>Shop small</span>
            <span>Swap something</span>
            <span>Share the love</span>
          </div>

          {scoped && (
            <Link
              className="pmk-center-link"
              to="/pride-store"
            >
              Explore every Pride market ↗
            </Link>
          )}

        </div>

        <PrideMarketScene />

      </header>

      {/* ── Community values ribbon ── */}

      <div className="pmk-market-ribbon">

        <span>
          <b aria-hidden="true">♡</b>
          Made with love
        </span>

        <span>
          <b aria-hidden="true">✦</b>
          Support local makers
        </span>

        <span>
          <b aria-hidden="true">↔</b>
          Give treasures a second life
        </span>

        <span>
          <b aria-hidden="true">❋</b>
          Every color belongs
        </span>

      </div>

      {/* ── Marketplace navigation ── */}

      <div
        className="pmk-toolbar"
        ref={browseRef}
      >
        <div
          className="pmk-tabs"
          role="group"
          aria-label="Store section"
        >
          {[
            ['all', 'Discover all'],
            ['items', 'Market finds'],
            ['vendors', 'Vendor shops']
          ].map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={section === key}
              onClick={() => changeSection(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="pmk-text-button"
          disabled={loading}
          onClick={() => setRevision(n => n + 1)}
        >
          Refresh ↻
        </button>
      </div>

      {/* ── Search and filters ── */}

      <form
        className="pmk-filters"
        onSubmit={apply}
      >
        <label className="pmk-search">

          <span>Find your next favorite</span>

          <input
            type="search"
            placeholder="Items, makers, Pride centers…"
            maxLength={150}
            value={draft.q}
            onChange={e =>
              setDraft(p => ({
                ...p,
                q: e.target.value
              }))
            }
          />

        </label>

        <details>

          <summary>Filters & sorting</summary>

          <div className="pmk-filter-grid">

            {[
              'category',
              ...(!scoped ? ['state', 'city'] : [])
            ].map(key => (
              <label key={key}>

                <span>{key}</span>

                <input
                  value={draft[key]}
                  maxLength={100}
                  placeholder={
                    key === 'state'
                      ? 'e.g. CT'
                      : `Exact ${key}`
                  }
                  onChange={e =>
                    setDraft(p => ({
                      ...p,
                      [key]: e.target.value
                    }))
                  }
                />

              </label>
            ))}

            {section !== 'vendors' && (
              <>
                <label>
                  Listing type

                  <select
                    value={draft.listing_type}
                    onChange={e =>
                      setDraft(p => ({
                        ...p,
                        listing_type: e.target.value
                      }))
                    }
                  >
                    <option value="">All types</option>

                    {Object.entries(TYPES).map(
                      ([value, label]) => (
                        <option
                          key={value}
                          value={value}
                        >
                          {label}
                        </option>
                      )
                    )}
                  </select>
                </label>

                <label>
                  Sort items

                  <select
                    value={draft.sort}
                    onChange={e =>
                      setDraft(p => ({
                        ...p,
                        sort: e.target.value
                      }))
                    }
                  >
                    {[
                      ['newest', 'Featured & newest'],
                      ['price_low', 'Price: low to high'],
                      ['price_high', 'Price: high to low'],
                      ['popular', 'Most viewed'],
                      ['name', 'Name A–Z']
                    ].map(([value, label]) => (
                      <option
                        key={value}
                        value={value}
                      >
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <label className="pmk-check">

              <input
                type="checkbox"
                checked={draft.featured}
                onChange={e =>
                  setDraft(p => ({
                    ...p,
                    featured: e.target.checked
                  }))
                }
              />

              Featured only

            </label>
          </div>
        </details>

        <div className="pmk-filter-actions">

          <button
            className="pmk-primary"
            type="submit"
          >
            Search
          </button>

          <button
            type="button"
            onClick={reset}
          >
            Reset
          </button>

        </div>
      </form>

      {/* ── Marketplace results ── */}

      {loading ? (

        <MarketLoading compact={scoped} />

      ) : error ? (

        <div
          className="pmk-empty"
          role="alert"
        >
          <h2>We couldn’t open the market.</h2>

          <p>{error}</p>

          <button
            type="button"
            onClick={() => setRevision(n => n + 1)}
          >
            Try again
          </button>
        </div>

      ) : result && (
        <>
          <div
            className="pmk-results-summary"
            role="status"
          >
            {Number(
              result.counts?.items || 0
            ).toLocaleString()}

            {' finds · '}

            {Number(
              result.counts?.vendors || 0
            ).toLocaleString()}

            {' vendor shops'}

            {filters.listing_type && (
              <span>
                Listing-type filters show items only.
              </span>
            )}
          </div>

          {/* ── Community market finds ── */}

          {section !== 'vendors' && (
            <section className="pmk-section">

              <div className="pmk-section-title">
                <div>

                  <span className="pmk-eyebrow">
                    A new home for something lovely
                  </span>

                  <h2>
                    Community <em>finds.</em>
                  </h2>

                </div>

                <span>
                  {result.counts?.items || 0} items
                </span>
              </div>

              {result.items.length ? (

                <div className="pmk-items">

                  {result.items.map(item => (
                    <MarketItemCard
                      key={item.id}
                      item={item}
                      onOpen={(row, button) => {
                        opener.current = button;
                        setSelected(row);
                      }}
                    />
                  ))}

                </div>

              ) : (

                <div className="pmk-empty">
                  <h3>No finds here just yet.</h3>

                  <p>
                    Try another search or check back
                    for new listings.
                  </p>
                </div>

              )}

              <MarketPager
                label="Items"
                pagination={result.pagination.items}
                busy={loading}
                onPage={page =>
                  setPages(p => ({
                    ...p,
                    items: page
                  }))
                }
              />

            </section>
          )}

          {/* ── Participating vendor shops ── */}

          {section !== 'items' &&
            !filters.listing_type && (

            <section className="pmk-section pmk-maker-section">

              <div className="pmk-section-title">

                <div>
                  <span className="pmk-eyebrow">
                    Meet the people behind the good things
                  </span>

                  <h2>
                    Small shops. <em>Big heart.</em>
                  </h2>
                </div>

                <span>
                  {result.counts?.vendors || 0} vendors
                </span>

              </div>

              {result.vendors.length ? (

                <div className="pmk-vendors">

                  {result.vendors.map(vendor => (
                    <MarketVendorCard
                      key={vendor.id}
                      vendor={vendor}
                    />
                  ))}

                </div>

              ) : (

                <div className="pmk-empty">
                  <h3>More makers are on the way.</h3>

                  <p>
                    No participating vendors match
                    this search.
                  </p>
                </div>

              )}

              <MarketPager
                label="Vendors"
                pagination={result.pagination.vendors}
                busy={loading}
                onPage={page =>
                  setPages(p => ({
                    ...p,
                    vendors: page
                  }))
                }
              />

            </section>
          )}
        </>
      )}

      {/* ── Pride Store footer ── */}

      <footer className="pmk-footer">

        <strong>
          Encorbit <span>♡</span> Pride
        </strong>

        <p>Every color has a place here.</p>

        <Link to="/pride-network">
          Explore the Pride Network →
        </Link>

      </footer>

      {/* ── Item details and purchase inquiries ── */}

      {selected && (
        <MarketItemDialog
          key={selected.id}
          item={selected}
          apiBase={apiBase}
          onClose={() => {
            setSelected(null);
            opener.current?.focus();
          }}
        />
      )}

    </div>
  );
}
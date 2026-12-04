import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { usePrideAuth } from "./PrideAuthContext";

const endpoint =
  "https://singspacebackend.onrender.com/api/pride-dashboard/resources";
const uploadUrl = "https://api.cloudinary.com/v1_1/dcw0wqlse/image/upload";
const uploadPreset = "karaoke";
const button = "rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-50";
const field = "mt-1 block w-full min-w-0 rounded-lg border border-white/20 bg-[#24202e] px-3 py-2 text-sm text-white";
const newResource = {
  title: "",
  category: "",
  description: "",
  image_url: "",
  links: [],
  sort_order: 0,
  is_active: true,
};

function errorMessage(error) {
  return (
    error.response?.data?.error ||
    error.message ||
    "Unable to reach the resource manager."
  );
}

function webUrl(value) {
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function ResourceEditor({ resource, saving, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => ({ ...newResource, ...resource }));
  const [error, setError] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const upload = useRef(null);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => upload.current?.abort(), []);

  const set = (key, value) =>
    setDraft((current) => ({ ...current, [key]: value }));
  function changeLink(index, key, value) {
    set(
      "links",
      draft.links.map((link, i) =>
        i === index ? { ...link, [key]: value } : link,
      ),
    );
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || upload.current) return;
    const data = {
      title: draft.title.trim(),
      category: draft.category.trim(),
      description: draft.description?.trim() || null,
      image_url: draft.image_url?.trim() || null,
      links: draft.links.map((link) => ({
        label: link.label.trim() || "Visit link",
        url: link.url.trim(),
      })),
      sort_order: Number(draft.sort_order),
      is_active: draft.is_active,
    };
    if (!data.title || !data.category)
      return setError("Enter a title and category.");
    if (!file && data.image_url && !webUrl(data.image_url))
      return setError("Use a full HTTP or HTTPS URL for the image.");
    const invalid = data.links.findIndex((link) => !webUrl(link.url));
    if (invalid >= 0)
      return setError(
        `Enter a full HTTP or HTTPS URL for link ${invalid + 1}.`,
      );
    setError("");
    if (file) {
      const controller = new AbortController();
      upload.current = controller;
      setUploading(true);
      try {
        const body = new FormData();
        body.append("file", file);
        body.append("upload_preset", uploadPreset);
        const response = await fetch(uploadUrl, {
          method: "POST",
          body,
          credentials: "omit",
          signal: controller.signal,
        });
        const image = await response.json();
        if (!response.ok)
          throw new Error(image.error?.message || "Image upload failed.");
        if (
          !webUrl(image.secure_url) ||
          !image.secure_url.startsWith("https://") ||
          image.secure_url.length > 1000
        ) {
          throw new Error("Cloudinary did not return a usable image URL.");
        }
        if (controller.signal.aborted) return;
        data.image_url = image.secure_url;
        set("image_url", data.image_url);
        setFile(null);
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(`Could not upload the image. ${failure.message}`);
        return;
      } finally {
        upload.current = null;
        if (!controller.signal.aborted) setUploading(false);
      }
    }
    await onSave(resource?.id, data);
  }

  return (
    <form
      onSubmit={submit}
      aria-label={`${resource ? "Edit" : "Add"} resource`}
    >
      <fieldset
        disabled={saving || uploading}
        className="min-w-0 space-y-3 text-sm"
      >
        <legend className="mb-3 font-semibold">
          {resource ? "Edit resource" : "New resource"}
        </legend>
        <label className="block">
          Title
          <input
            autoFocus
            required
            maxLength={250}
            className={field}
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </label>
        <label className="block">
          Category
          <input
            required
            maxLength={100}
            className={field}
            value={draft.category}
            onChange={(e) => set("category", e.target.value)}
          />
        </label>
        <label className="block">
          Description
          <textarea
            rows={3}
            maxLength={20000}
            className={field}
            value={draft.description || ""}
            onChange={(e) => set("description", e.target.value)}
          />
        </label>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Resource image (optional)</legend>
          <label className="block">
            Upload image
            <input
              type="file"
              accept="image/*"
              className={field}
              onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = "";
                if (!selected) return;
                if (selected.type && !selected.type.startsWith("image/")) {
                  setError("Choose an image file.");
                  return;
                }
                setError("");
                setFile(selected);
              }}
            />
          </label>
          {!file && (
            <label className="block">
              Image URL
              <input
                type="url"
                maxLength={1000}
                placeholder="https://…"
                className={field}
                value={draft.image_url || ""}
                onChange={(e) => set("image_url", e.target.value)}
              />
            </label>
          )}
          {file && (
            <p className="text-xs">{file.name} · Uploads when you save</p>
          )}
          {(preview || webUrl(draft.image_url)) && (
            <img
              className="h-24 max-w-full rounded-lg object-contain"
              src={preview || draft.image_url}
              alt="Resource image preview"
            />
          )}
          {(file || draft.image_url) && (
            <button
              type="button"
              className={button}
              onClick={() => {
                setFile(null);
                set("image_url", "");
                setError("");
              }}
            >
              Remove image
            </button>
          )}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Links</legend>
          {draft.links.map((link, i) => (
            <div
              key={i}
              className="space-y-2 rounded-xl border border-white/10 p-3"
            >
              <label className="block">
                Link {i + 1} label
                <input
                  maxLength={120}
                  placeholder="Visit link"
                  className={field}
                  value={link.label}
                  onChange={(e) => changeLink(i, "label", e.target.value)}
                />
              </label>
              <label className="block">
                Link {i + 1} URL
                <input
                  required
                  maxLength={2000}
                  type="url"
                  placeholder="https://…"
                  className={field}
                  value={link.url}
                  onChange={(e) => changeLink(i, "url", e.target.value)}
                />
              </label>
              <button
                type="button"
                className={button}
                aria-label={`Remove link ${i + 1}`}
                onClick={() =>
                  set(
                    "links",
                    draft.links.filter((_, index) => index !== i),
                  )
                }
              >
                Remove link
              </button>
            </div>
          ))}
          <button
            type="button"
            className={button}
            disabled={draft.links.length >= 25}
            onClick={() =>
              set("links", [...draft.links, { label: "", url: "" }])
            }
          >
            Add link
          </button>
        </fieldset>
        <label className="block">
          Order within category
          <input
            required
            type="number"
            min="0"
            max="100000"
            step="1"
            className={field}
            value={draft.sort_order}
            onChange={(e) => set("sort_order", e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={draft.is_active}
            onChange={(e) => set("is_active", e.target.checked)}
          />{" "}
          Active resource
        </label>
        {error && (
          <p role="alert" className="text-rose-200">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className="ipd-primary"
          >
            {uploading
              ? "Uploading image…"
              : saving
                ? "Saving…"
                : "Save resource"}
          </button>
          <button type="button" className={button} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export default function PrideManageResources({ onUnauthorized }) {
  const { token, prideId, loaded, isAuthenticated } = usePrideAuth();
  if (!loaded) return <p role="status">Loading Pride session…</p>;
  if (!isAuthenticated || !token || !prideId)
    return <p role="alert">Sign in to manage your center’s resources.</p>;
  return (
    <ResourceList
      key={`${prideId}:${token}`}
      token={token}
      prideId={Number(prideId)}
      onUnauthorized={onUnauthorized}
    />
  );
}

function ResourceList({ token, prideId, onUnauthorized }) {
  const [editor, setEditor] = useState(null);
  const authorization = `Bearer ${token.replace(/^Bearer\s+/i, "")}`;
  const [resources, setResources] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const editing = Boolean(editor);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const writeLock = useRef(false);

  const mutation = useRef(null);
  useEffect(() => () => mutation.current?.abort(), []);

  useEffect(() => {
    setError("");
    if (editing) {
      setNotice("");
      return;
    }
    const controller = new AbortController();
    async function load() {
      setResources(null);
      try {
        const { data } = await axios.get(endpoint, {
          headers: { Authorization: authorization },
          signal: controller.signal,
        });
        if (
          !Array.isArray(data.resources) ||
          data.resources.some((r) => Number(r.pride_id) !== prideId)
        ) {
          throw new Error(
            "Could not verify the resource list for this Pride Center.",
          );
        }
        if (!controller.signal.aborted) setResources(data.resources);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.response?.status === 401) onUnauthorized?.();
        setError(errorMessage(failure));
      }
    }
    load();
    return () => controller.abort();
  }, [authorization, prideId, revision, editing, onUnauthorized]);

  function openEditor(resource) {
    setError("");
    setNotice("");
    setEditor(resource);
  }

  async function write(method, id, data, success) {
    if (writeLock.current) return;
    writeLock.current = true;
    const controller = new AbortController();
    mutation.current = controller;
    setSaving(true);
    setNotice("");
    setError("");
    try {
      await axios({
        method,
        signal: controller.signal,
        url: id == null ? endpoint : `${endpoint}/${id}`,
        headers: { Authorization: authorization },
        data,
      });
      if (controller.signal.aborted) return;
      setEditor(null);
      setResources(null);
      setNotice(success);
      setRevision((current) => current + 1);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.response?.status === 401) onUnauthorized?.();
      setError(errorMessage(failure));
    } finally {
      writeLock.current = false;
      mutation.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  function save(id, values) {
    return id == null
      ? write("post", null, values, "Resource created.")
      : write("patch", id, values, "Resource updated.");
  }

  function remove(resource) {
    if (
      window.confirm(`Permanently delete “${resource.title}” from your center?`)
    ) {
      write("delete", resource.id, undefined, "Resource deleted.");
    }
  }

  return (
    <section aria-label="Manage resources" className="space-y-4 text-[#f6f1ed]">
      {!editor && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Resource directory</h2>
          <button
            type="button"
            className="ipd-primary"
            disabled={saving}
            onClick={() => openEditor("new")}
          >
            Add resource
          </button>
        </div>
      )}
      <p role="status" className="text-xs text-slate-200">
        {notice ||
          (!editing && !resources && !error ? "Loading resources…" : "")}
      </p>
      {error && (
        <div role="alert" className="space-y-2 text-sm text-rose-200">
          <p>{error}</p>
          {!editing && !resources && (
            <button
              type="button"
              className={button}
              onClick={() => setRevision((v) => v + 1)}
            >
              Retry loading resources
            </button>
          )}
        </div>
      )}
      {editor ? (
        <ResourceEditor
          key={editor.id ?? "new"}
          resource={editor === "new" ? null : editor}
          saving={saving}
          onSave={save}
          onCancel={() => openEditor(null)}
        />
      ) : resources?.length === 0 ? (
        <p className="text-sm text-slate-300">No resources yet.</p>
      ) : (
        <ul className="space-y-2">
          {resources?.map((resource) => (
            <li
              key={resource.id}
              className="space-y-2 rounded-xl border border-white/10 p-3"
            >
              <div className="flex items-start gap-2">
                {webUrl(resource.image_url) && (
                  <img
                    loading="lazy"
                    alt=""
                    src={resource.image_url}
                    className="h-12 w-12 shrink-0 rounded-lg object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="break-words font-semibold">{resource.title}</p>
                  <p className="break-words text-xs text-slate-300">
                    {resource.category} · Order {resource.sort_order} ·{" "}
                    {resource.is_active ? "Active" : "Inactive"}
                  </p>
                </div>
              </div>
              {resource.description && (
                <p className="whitespace-pre-wrap break-words text-sm text-slate-300">
                  {resource.description}
                </p>
              )}
              {resource.links?.length > 0 && (
                <ul className="space-y-1">
                  {resource.links.map((link, i) => (
                    <li key={i} className="break-words text-xs">
                      {webUrl(link.url) ? (
                        <a
                          className="text-violet-200 underline"
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {link.label}
                        </a>
                      ) : (
                        link.label
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={saving}
                  onClick={() => openEditor(resource)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={saving}
                  onClick={() =>
                    write(
                      "patch",
                      resource.id,
                      { is_active: !resource.is_active },
                      "Resource visibility updated.",
                    )
                  }
                >
                  {resource.is_active ? "Deactivate" : "Activate"}
                </button>
                <button
                  type="button"
                  className={`${button} text-rose-200`}
                  disabled={saving}
                  onClick={() => remove(resource)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

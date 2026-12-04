import { useState } from 'react'
import AdminConfirmDialog from './AdminConfirmDialog.jsx'
import { Button, Form, FormField, Heading, Layout, List, Text } from './base/index.js'
import { blogApi } from '../utils/blogApi.js'
import './AdminCategoryManager.css'

const EMPTY_DRAFT = Object.freeze({ name: '', description: '' })

/**
 * Creates, renames, describes, and deletes blog categories (tags). Readers
 * filter the blog by these categories, and authors assign them in the post
 * editor. Deletion explains how many posts are affected before proceeding.
 *
 * @param {object} props The manager properties.
 * @param {readonly object[]} props.tags Categories with post counts.
 * @param {(tags: object[]) => void} props.onChange Receives the updated category list.
 * @param {() => void} props.onSessionExpired Called when the server reports the session ended.
 * @returns {import('react').JSX.Element} The category manager.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminCategoryManager({ tags, onChange, onSessionExpired }) {
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [createState, setCreateState] = useState({ busy: false, errors: {}, message: null })
  const [editing, setEditing] = useState(null)
  const [editState, setEditState] = useState({ busy: false, errors: {} })
  const [removing, setRemoving] = useState(null)
  const [removeState, setRemoveState] = useState({ busy: false, error: '' })

  function handleFailure(error, setState) {
    if (error.status === 401 || error.status === 403) {
      onSessionExpired()
      return
    }
    setState(error)
  }

  async function create(event) {
    event.preventDefault()
    setCreateState({ busy: true, errors: {}, message: null })
    try {
      const { tag } = await blogApi.createTag(draft)
      onChange([...tags, tag].sort((a, b) => a.name.localeCompare(b.name)))
      setDraft(EMPTY_DRAFT)
      setCreateState({ busy: false, errors: {}, message: { type: 'success', text: `Added “${tag.name}”.` } })
    } catch (error) {
      handleFailure(error, (failure) => setCreateState({
        busy: false,
        errors: failure.fields ?? {},
        message: { type: 'error', text: failure.message },
      }))
    }
  }

  async function saveEdit(event) {
    event.preventDefault()
    setEditState({ busy: true, errors: {} })
    try {
      const { tag } = await blogApi.updateTag(editing.id, { name: editing.name, description: editing.description })
      onChange(tags
        .map((item) => (item.id === tag.id ? { ...item, ...tag } : item))
        .sort((a, b) => a.name.localeCompare(b.name)))
      setEditing(null)
      setEditState({ busy: false, errors: {} })
    } catch (error) {
      handleFailure(error, (failure) => setEditState({ busy: false, errors: { ...(failure.fields ?? {}), form: failure.message } }))
    }
  }

  async function confirmRemove() {
    setRemoveState({ busy: true, error: '' })
    try {
      await blogApi.deleteTag(removing.id)
      onChange(tags.filter((item) => item.id !== removing.id))
      setRemoving(null)
      setRemoveState({ busy: false, error: '' })
    } catch (error) {
      handleFailure(error, (failure) => setRemoveState({ busy: false, error: failure.message }))
    }
  }

  return (
    <Layout className="admin-card admin-categories">
      <Heading level={2} className="admin-card__heading">Categories</Heading>
      <Text className="admin-card__intro">
        Readers filter the blog by these categories, and a post's first category (alphabetically) becomes part of its web address. Posts without a category are filed under General. Only categories with at least one published post appear on the public blog.
      </Text>

      <Form onSubmit={create} ariaLabel="Add a category" noValidate className="admin-categories__create">
        <FormField
          id="new-category-name"
          label="New category name"
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          maxLength={40}
          error={createState.errors.name ?? createState.errors.slug}
          placeholder="e.g. Seasonal health"
        />
        <FormField
          id="new-category-description"
          label="Description (optional)"
          value={draft.description}
          onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          maxLength={160}
          error={createState.errors.description}
        />
        <Button type="submit" disabled={createState.busy || !draft.name.trim()}>
          {createState.busy ? 'Adding…' : 'Add category'}
        </Button>
      </Form>
      {createState.message ? (
        <Text
          role={createState.message.type === 'error' ? 'alert' : 'status'}
          className={`admin-status admin-status--${createState.message.type}`}
        >
          {createState.message.text}
        </Text>
      ) : null}

      {tags.length > 0 ? (
        <List
          ariaLabel="Categories"
          className="admin-categories__list"
          items={tags.map((tag) => (
            editing?.id === tag.id ? (
              <Form key={tag.id} onSubmit={saveEdit} ariaLabel={`Edit ${tag.name}`} noValidate className="admin-categories__edit">
                <FormField
                  id={`category-${tag.id}-name`}
                  label="Name"
                  value={editing.name}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                  maxLength={40}
                  error={editState.errors.name ?? editState.errors.slug}
                />
                <FormField
                  id={`category-${tag.id}-description`}
                  label="Description"
                  value={editing.description}
                  onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                  maxLength={160}
                  error={editState.errors.description}
                />
                {editState.errors.form ? <Text role="alert" className="admin-status admin-status--error">{editState.errors.form}</Text> : null}
                <Layout variant="actions">
                  <Button type="submit" disabled={editState.busy}>{editState.busy ? 'Saving…' : 'Save'}</Button>
                  <Button variant="ghost" onClick={() => setEditing(null)} disabled={editState.busy}>Cancel</Button>
                </Layout>
              </Form>
            ) : (
              <Layout key={tag.id} className="admin-categories__row">
                <Layout className="admin-categories__details">
                  <Text as="strong" className="admin-categories__name">{tag.name}</Text>
                  {tag.description ? <Text as="span" variant="note">{tag.description}</Text> : null}
                  <Text as="span" variant="note">
                    {tag.postCount} {tag.postCount === 1 ? 'post' : 'posts'} · {tag.publishedCount} published
                  </Text>
                </Layout>
                {tag.isDefault ? (
                  <Text as="span" variant="note" className="admin-categories__default">
                    Default for posts without a category
                  </Text>
                ) : (
                <Layout variant="actions" className="admin-categories__actions">
                  <Button
                    variant="ghost"
                    ariaLabel={`Edit ${tag.name}`}
                    onClick={() => {
                      setEditState({ busy: false, errors: {} })
                      setEditing({ id: tag.id, name: tag.name, description: tag.description ?? '' })
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="text"
                    className="admin-danger"
                    ariaLabel={`Delete ${tag.name}`}
                    onClick={() => {
                      setRemoveState({ busy: false, error: '' })
                      setRemoving(tag)
                    }}
                  >
                    Delete
                  </Button>
                </Layout>
                )}
              </Layout>
            )
          ))}
        />
      ) : (
        <Text variant="note">No categories yet. Add the first one above.</Text>
      )}

      <AdminConfirmDialog
        open={Boolean(removing)}
        title={`Delete “${removing?.name ?? ''}”?`}
        message={removing?.postCount
          ? `${removing.postCount} ${removing.postCount === 1 ? 'post uses' : 'posts use'} this category. The posts will stay, but they will no longer be filed under it.`
          : 'No posts use this category.'}
        confirmLabel="Delete category"
        busy={removeState.busy}
        error={removeState.error}
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
    </Layout>
  )
}

export default AdminCategoryManager

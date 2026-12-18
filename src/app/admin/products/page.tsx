'use client';

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FolderTree,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { CATEGORY_TAXONOMY, getFlattenedCategoryOptions } from '@/config/categories.config';
import { getAdminAuthHeaders } from '@/features/admin/utils/admin-fetch';
import { useToast } from '@/providers';
import { autoCategorizeProduct } from '@/shared/utils/auto-categorizer';
import { useAdminAuthStore } from '@/stores';

export default function AdminProductsPage() {
  const user = useAdminAuthStore((s) => s.user);

  const isOwner =
    String(user?.role || '').toUpperCase() === 'OWNER' ||
    String(user?.role || '').toUpperCase() === 'SUPER_ADMIN' ||
    user?.email === 'gurvindersingh0218@gmail.com';

  const isSupervisor = String(user?.role || '').toUpperCase() === 'SUPERVISOR';

  const [products, setProducts] = useState<any[]>([]);
  const [counts, setCounts] = useState<any>({
    ALL: 0,
    active: 0,
    pending_approval: 0,
    draft: 0,
    archived: 0,
  });
  const [activeTab, setActiveTab] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [isAutoCategorizing, setIsAutoCategorizing] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<any>({ total: 0, pages: 1 });

  // Move Category Modal State
  const [editingProductCategory, setEditingProductCategory] = useState<any | null>(null);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [categoryModalSearch, setCategoryModalSearch] = useState<string>('');
  const [categoryModalGroup, setCategoryModalGroup] = useState<string>('ALL');
  const [isMovingCategory, setIsMovingCategory] = useState(false);

  // Product Details Drawer State
  const [selectedProductForDetails, setSelectedProductForDetails] = useState<any | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [newProductCategoryIds, setNewProductCategoryIds] = useState<string[]>([
    'cat_women_sarees',
  ]);
  const [newProductCatSearch, setNewProductCatSearch] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncingCatalog, setIsSyncingCatalog] = useState(false);

  const flattenedCategories = getFlattenedCategoryOptions();

  const { toast } = useToast();

  const fetchProducts = useCallback(async () => {
    setIsLoading(true);
    try {
      const url = new URL('/api/v1/admin/products', window.location.origin);
      url.searchParams.set('_t', String(Date.now()));
      url.searchParams.set('status', activeTab);
      if (selectedCategory !== 'ALL') {
        url.searchParams.set('categoryId', selectedCategory);
      }
      url.searchParams.set('page', String(page));
      url.searchParams.set('limit', '10');
      if (search) url.searchParams.set('q', search);

      const res = await fetch(url.toString(), { cache: 'no-store' });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setProducts(data.data || []);
        if (data.pagination) setPagination(data.pagination);
        if (data.counts) setCounts(data.counts);
      } else {
        toast(data?.message || 'Failed to fetch products.', 'error');
      }
    } catch (err: any) {
      console.error('Failed to fetch admin products:', err);
      toast('Network connection error while fetching products.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, selectedCategory, page, search, toast]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    if (isSupervisor) {
      toast('Supervisor accounts are read-only and cannot change product status.', 'error');
      return;
    }

    const nextStatus = currentStatus === 'active' ? 'draft' : 'active';
    try {
      const res = await fetch(`/api/v1/admin/products/${id}`, {
        method: 'PATCH',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (data.success) {
        toast(data.message || 'Status updated!', 'success');
        fetchProducts();
      } else {
        toast(data.message || 'Failed to update status.', 'error');
      }
    } catch (err: any) {
      toast(err.message || 'Error updating status.', 'error');
    }
  };

  const handleDelete = async (id: string, prodName: string) => {
    if (!isOwner) {
      toast('Only the Store Owner can delete products from the catalog.', 'error');
      return;
    }

    if (!confirm(`Are you sure you want to delete product "${prodName}"?`)) return;
    try {
      const res = await fetch(`/api/v1/admin/products/${id}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
      });
      const data = await res.json();
      if (data.success) {
        toast(data.message || 'Product deleted!', 'success');
        fetchProducts();
      } else {
        toast(data.message || 'Failed to delete product.', 'error');
      }
    } catch (err: any) {
      toast(err.message || 'Error deleting product.', 'error');
    }
  };

  const handleToggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId],
    );
  };

  const handleSelectAllFiltered = (filteredList: any[]) => {
    const idsToAdd = filteredList.map((c) => c.id);
    setSelectedCategoryIds((prev) => Array.from(new Set([...prev, ...idsToAdd])));
  };

  const handleClearSelectedCategories = () => {
    setSelectedCategoryIds([]);
  };

  const handleMoveCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProductCategory || selectedCategoryIds.length === 0) {
      toast('Please select at least one category checkbox.', 'error');
      return;
    }

    setIsMovingCategory(true);
    try {
      const res = await fetch(`/api/v1/admin/products/${editingProductCategory.id}`, {
        method: 'PATCH',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'include',
        body: JSON.stringify({
          categoryId: selectedCategoryIds[0],
          categoryIds: selectedCategoryIds,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast('Product categories updated successfully!', 'success');
        setEditingProductCategory(null);
        setSelectedCategoryIds([]);
        setCategoryModalSearch('');
        fetchProducts();
      } else {
        toast(data.message || 'Failed to update categories.', 'error');
      }
    } catch (err: any) {
      toast(err.message || 'Error updating product categories.', 'error');
    } finally {
      setIsMovingCategory(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSupervisor) {
      toast('Supervisor role is read-only. Cannot create products.', 'error');
      return;
    }

    if (!name.trim() || !price) {
      toast('Please enter product title and price.', 'error');
      return;
    }

    if (newProductCategoryIds.length === 0) {
      toast('Please select at least one category.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/admin/products', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          price: Number(price),
          stock: Number(stock) || 10,
          categoryName: newProductCategoryIds[0],
          categoryIds: newProductCategoryIds,
          imageUrl: imageUrl.trim(),
        }),
      });

      const data = await res.json();
      if (data.success) {
        toast(data.message || 'Product created successfully!', 'success');
        setName('');
        setPrice('');
        setStock('');
        setNewProductCategoryIds(['cat_women_sarees']);
        setImageUrl('');
        setIsAdding(false);
        fetchProducts();
      } else {
        toast(data.message || 'Failed to create product.', 'error');
      }
    } catch (err: any) {
      toast(err.message || 'An error occurred.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAutoCategorizeAll = async () => {
    if (
      !confirm(
        'Run Smart Auto-Categorization on all products in the catalogue? This will automatically match and assign relevant categories based on product title, price, and store taxonomy.',
      )
    ) {
      return;
    }

    setIsAutoCategorizing(true);
    try {
      const res = await fetch('/api/v1/admin/products/auto-categorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      const data = await res.json();
      if (data.success) {
        toast(data.message || `Auto-categorized ${data.updatedCount} products!`, 'success');
        fetchProducts();
      } else {
        toast(data.message || 'Auto-categorization failed.', 'error');
      }
    } catch (err: any) {
      toast(err.message || 'Error running auto-categorization.', 'error');
    } finally {
      setIsAutoCategorizing(false);
    }
  };

  const handleAutoCategorizeSingle = (prod: any) => {
    if (!prod) return;
    const res = autoCategorizeProduct({
      name: prod.name,
      description: prod.description,
      price: Number(prod.price),
      compareAtPrice: prod.compareAtPrice ? Number(prod.compareAtPrice) : undefined,
      gender: prod.gender,
      fabric: prod.fabric,
      occasion: prod.occasion,
    });
    setSelectedCategoryIds(res.categoryIds);
    toast(
      `⚡ Auto-detected ${res.categoryIds.length} categories (${res.matchedLabels.slice(0, 3).join(', ')}...)`,
      'success',
    );
  };

  const handleAutoDetectNewProduct = () => {
    if (!name.trim()) {
      toast('Please enter a product title first.', 'error');
      return;
    }
    const res = autoCategorizeProduct({
      name: name.trim(),
      price: Number(price) || undefined,
    });
    setNewProductCategoryIds(res.categoryIds);
    toast(`⚡ Auto-assigned ${res.categoryIds.length} categories!`, 'success');
  };

  const handleSyncCatalog = async () => {
    setIsSyncingCatalog(true);
    try {
      let offset = 0;
      const limit = 10;
      let hasMore = true;
      let totalSynced = 0;

      while (hasMore) {
        const res = await fetch(`/api/v1/admin/catalog/sync?offset=${offset}&limit=${limit}`, {
          method: 'POST',
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          toast(data?.message || 'Failed to sync catalog batch.', 'error');
          break;
        }
        totalSynced += data.stats?.productsSynced || 0;
        hasMore = Boolean(data.hasMore);
        offset =
          data.nextOffset !== null && data.nextOffset !== undefined
            ? data.nextOffset
            : offset + limit;
        if (hasMore) {
          toast(`Synced batch... Continuing remaining products...`, 'info');
        }
      }

      toast(
        `All real shops and catalog products pushed to live DB! Total: ${totalSynced}`,
        'success',
      );
      fetchProducts();
    } catch (err: any) {
      toast(err.message || 'Failed to sync catalog.', 'error');
    } finally {
      setIsSyncingCatalog(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Read-Only Banner for Supervisor */}
      {isSupervisor && (
        <div className="bg-sky-50 border border-sky-200 text-sky-900 p-4 rounded-2xl flex items-center gap-3 text-xs font-bold shadow-xs">
          <Eye className="h-5 w-5 text-sky-600 shrink-0" />
          <span>
            Supervisor Read-Only Mode: You have view access to analyze product catalog insights
            &amp; inventory metrics. Product editing and deletion are restricted to Admin and Owner
            roles.
          </span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl md:text-3xl font-bold text-navy flex items-center gap-2.5">
            <ShoppingBag className="h-7 w-7 text-navy" />
            Product Catalog Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real DB Catalog: Manage active listings, stock inventory levels, and publication
            statuses
          </p>
        </div>
        {!isSupervisor && (
          <div className="flex items-center gap-2.5 flex-wrap">
            <Button
              variant="outline"
              disabled={isSyncingCatalog}
              className="rounded-full border-emerald-500/80 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 text-xs font-extrabold gap-1.5 cursor-pointer shadow-2xs"
              onClick={handleSyncCatalog}
              title="Push approved shops & genuine boutique products into the live database"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-emerald-600 ${isSyncingCatalog ? 'animate-spin' : ''}`}
              />
              {isSyncingCatalog ? 'Pushing Catalog...' : 'Push Real Products to DB'}
            </Button>
            <Button
              variant="outline"
              disabled={isAutoCategorizing}
              className="rounded-full border-orange/30 bg-orange/5 hover:bg-orange/10 text-orange text-xs font-extrabold gap-1.5 cursor-pointer shadow-2xs"
              onClick={handleAutoCategorizeAll}
              title="Automatically categorize all products based on title & price"
            >
              <Sparkles className="h-3.5 w-3.5 text-orange" />
              {isAutoCategorizing ? 'Categorizing...' : '⚡ Auto-Categorize All'}
            </Button>
            <Link
              href="/admin/products/new"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange hover:bg-orange/90 text-white text-xs font-extrabold shadow-md transition-colors"
            >
              <Plus className="h-4 w-4 text-white" /> List Product for Seller
            </Link>
            <Button
              className="rounded-full bg-navy hover:bg-navy-hover text-white text-xs font-extrabold gap-2 cursor-pointer shadow-md"
              onClick={() => setIsAdding(true)}
            >
              <Plus className="h-4 w-4 text-white" /> Quick Add
            </Button>
          </div>
        )}
      </div>

      {/* Tabs & Filters Card */}
      <Card className="p-6 border-slate-200 shadow-sm rounded-3xl space-y-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4 max-w-full overflow-x-auto scrollbar-none">
          {[
            { id: 'ALL', label: 'All Products', count: counts.ALL },
            { id: 'active', label: 'Active', count: counts.active },
            { id: 'pending_approval', label: 'Pending Approval', count: counts.pending_approval },
            { id: 'draft', label: 'Drafts', count: counts.draft },
            { id: 'archived', label: 'Archived', count: counts.archived },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setPage(1);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer shrink-0 whitespace-nowrap ${
                  isActive
                    ? 'bg-navy border-navy text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-navy hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Category Filter Row */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              fetchProducts();
            }}
            className="flex gap-2 flex-1 max-w-md"
          >
            <div className="relative flex-1">
              <Input
                placeholder="Search by name, SKU, category, or shop..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="rounded-full text-xs pl-10"
              />
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            </div>
            <Button
              type="submit"
              size="sm"
              className="rounded-full bg-navy hover:bg-navy-hover text-white text-xs font-extrabold px-5 cursor-pointer"
            >
              Search
            </Button>
          </form>

          {/* Category Dropdown Filter */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 whitespace-nowrap hidden md:inline">
              Category:
            </span>
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700 outline-none hover:bg-white focus:border-navy cursor-pointer transition-colors max-w-xs truncate shadow-2xs"
            >
              <option value="ALL">All Categories</option>
              {flattenedCategories.map((opt: any) => (
                <option key={opt.id} value={opt.id}>
                  {opt.breadcrumb}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Main Table */}
        <div className="overflow-x-auto pt-2">
          {isLoading ? (
            <div className="p-12 text-center text-slate-600 flex items-center justify-center gap-2.5">
              <div className="w-5 h-5 border-2 border-navy border-t-transparent rounded-full animate-spin" />
              <span className="font-semibold text-sm">Loading live database products...</span>
            </div>
          ) : products.length === 0 ? (
            <div className="p-12 text-center text-slate-500 space-y-2">
              <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-800 text-sm">No products found in database.</p>
              <p className="text-xs text-slate-500">
                Click &quot;Add New Product&quot; to add a product to the catalog.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 uppercase text-slate-400 font-bold tracking-wider">
                  <th className="pb-3 font-semibold">Product Info</th>
                  <th className="pb-3 font-semibold">Shop / Boutique</th>
                  <th className="pb-3 font-semibold">Category</th>
                  <th className="pb-3 font-semibold">Price</th>
                  <th className="pb-3 font-semibold">Stock</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => {
                  const primaryImg =
                    product.images?.find((img: any) => img.isPrimary) || product.images?.[0];

                  return (
                    <tr key={product.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="relative h-10 w-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-slate-400 select-none">
                            {primaryImg?.imageUrl ? (
                              <Image
                                src={primaryImg.imageUrl}
                                alt={product.name}
                                fill
                                className="object-cover select-none overflow-hidden [text-indent:-9999px]"
                              />
                            ) : (
                              <Tag className="h-4 w-4" />
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-slate-900 line-clamp-1">{product.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              SKU: {product.sku}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5">
                        <span className="font-bold text-navy block">
                          {product.shop?.name || 'Jiivaa Store'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-medium">
                          {product.shop?.owner?.name || 'Admin'}
                        </span>
                      </td>

                      <td className="py-3.5 font-medium text-slate-600">
                        {product.category?.name || 'Couture'}
                      </td>

                      <td className="py-3.5 font-extrabold text-emerald-700 font-mono">
                        ₹{Number(product.price || 0).toLocaleString('en-IN')}
                      </td>

                      <td className="py-3.5 font-semibold text-slate-700">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-mono">
                          {product.stock} units
                        </span>
                      </td>

                      <td className="py-3.5">
                        <span
                          className={`px-2.5 py-1 text-[10px] font-extrabold rounded-full border uppercase ${
                            product.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : product.status === 'pending_approval'
                                ? 'bg-orange/10 text-orange border-orange/30 animate-pulse'
                                : product.status === 'draft'
                                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {product.status}
                        </span>
                        {product.variants && product.variants.length > 0 ? (
                          <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-navy/5 text-navy border border-navy/20 block mt-1 w-fit">
                            {product.variants.length} Variants
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            Single Item
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-full text-[11px] h-7 cursor-pointer hover:bg-slate-100"
                            onClick={() => setSelectedProductForDetails(product)}
                            title="View Product & Variant Details"
                          >
                            <Eye className="h-3.5 w-3.5 text-slate-600 mr-1" /> Details
                          </Button>

                          {!isSupervisor && (
                            <Link
                              href={`/admin/products/${product.id}/edit`}
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-[11px] font-bold border border-orange/40 bg-orange/5 text-orange hover:bg-orange/15 transition-colors"
                              title="Edit Full Listing (Variants, Photos, AI)"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </Link>
                          )}

                          {!isSupervisor && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-full text-[11px] h-7 cursor-pointer text-navy border-navy/30 hover:bg-navy/5 font-bold"
                              onClick={() => {
                                setEditingProductCategory(product);
                                const initialIds: string[] = [];
                                if (product.categoryId) initialIds.push(product.categoryId);
                                if (
                                  product.category?.id &&
                                  !initialIds.includes(product.category.id)
                                ) {
                                  initialIds.push(product.category.id);
                                }
                                if (
                                  product.category?.slug &&
                                  !initialIds.includes(product.category.slug)
                                ) {
                                  initialIds.push(product.category.slug);
                                }
                                if (product.metaKeywords) {
                                  const splitTags = product.metaKeywords
                                    .split(',')
                                    .map((t: string) => t.trim())
                                    .filter(Boolean);
                                  for (const tag of splitTags) {
                                    if (!initialIds.includes(tag)) initialIds.push(tag);
                                  }
                                }
                                setSelectedCategoryIds(
                                  initialIds.length > 0 ? initialIds : ['cat_women_sarees'],
                                );
                                setCategoryModalSearch('');
                              }}
                              title="Move / Assign Product Categories"
                            >
                              <FolderTree className="h-3.5 w-3.5 mr-1 text-orange" /> Move /
                              Categories
                            </Button>
                          )}

                          {!isSupervisor && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-full text-[11px] h-7 cursor-pointer"
                              onClick={() => handleToggleStatus(product.id, product.status)}
                            >
                              {product.status === 'active' ? 'Make Draft' : 'Publish Live'}
                            </Button>
                          )}

                          {/* DELETE Product Button: ONLY visible to OWNER */}
                          {isOwner && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="rounded-full text-rose-600 hover:text-rose-700 h-7 cursor-pointer"
                              onClick={() => handleDelete(product.id, product.name)}
                              title="Delete Product"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        {pagination.pages > 1 && (
          <div className="p-4 bg-slate-100/90 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 font-medium rounded-b-2xl">
            <span>
              Page <strong className="text-navy">{page}</strong> of{' '}
              <strong className="text-navy">{pagination.pages}</strong> ({pagination.total} Total
              Catalog Items)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="px-3.5 py-1.5 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl font-bold disabled:opacity-50 flex items-center gap-1 shadow-2xs cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <button
                disabled={page >= pagination.pages}
                onClick={() => setPage(page + 1)}
                className="px-3.5 py-1.5 bg-navy hover:bg-navy-hover text-white rounded-xl font-extrabold disabled:opacity-50 flex items-center gap-1 shadow-xs cursor-pointer transition-colors"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </Card>

      {/* Move / Multi-Category Assignment Product Drawer */}
      {!isSupervisor && editingProductCategory && (
        <Drawer
          open={Boolean(editingProductCategory)}
          onClose={() => {
            setEditingProductCategory(null);
            setSelectedCategoryIds([]);
            setCategoryModalSearch('');
          }}
          title={`Assign Categories: ${editingProductCategory.name}`}
          side="right"
        >
          <form onSubmit={handleMoveCategorySubmit} className="space-y-4 p-2 text-xs">
            {/* Current & Selected Categories Summary */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-extrabold text-navy uppercase tracking-wider text-[11px]">
                  Selected Categories ({selectedCategoryIds.length})
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAutoCategorizeSingle(editingProductCategory)}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-orange bg-orange/10 px-2.5 py-0.5 rounded-full hover:bg-orange/20 cursor-pointer border border-orange/30 transition-colors shadow-2xs"
                    title="Auto-detect categories using title & taxonomy"
                  >
                    <Sparkles className="h-3 w-3 text-orange" />⚡ Auto-Detect
                  </button>
                  {selectedCategoryIds.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearSelectedCategories}
                      className="text-[10px] font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              </div>

              {selectedCategoryIds.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                  {selectedCategoryIds.map((id) => {
                    const found = flattenedCategories.find(
                      (c: any) => c.id === id || c.slug === id,
                    );
                    const label = found ? found.name : id;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-navy text-white text-[11px] font-bold shadow-2xs"
                      >
                        <FolderTree className="h-3 w-3 text-orange" />
                        <span className="truncate max-w-[150px]">{label}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleCategory(id)}
                          className="hover:text-orange font-black text-xs leading-none cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 italic">
                  No categories selected yet. Check one or more categories below.
                </p>
              )}
            </div>

            {/* Department Quick Filter Buttons matching website taxonomy */}
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                Quick Category Groups:
              </span>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setCategoryModalGroup('ALL')}
                  className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 transition-all cursor-pointer ${
                    categoryModalGroup === 'ALL'
                      ? 'bg-navy text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All Categories
                </button>
                {CATEGORY_TAXONOMY.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setCategoryModalGroup(grp.id)}
                    className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 transition-all cursor-pointer ${
                      categoryModalGroup === grp.id
                        ? 'bg-navy text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {grp.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick search input */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700 block text-xs">
                  Search &amp; Check Categories *
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const currentFiltered = flattenedCategories.filter((c: any) => {
                        const matchSearch = categoryModalSearch
                          ? c.breadcrumb
                              .toLowerCase()
                              .includes(categoryModalSearch.toLowerCase().trim())
                          : true;
                        const matchGroup =
                          categoryModalGroup === 'ALL'
                            ? true
                            : c.mainGroupId === categoryModalGroup;
                        return matchSearch && matchGroup;
                      });
                      handleSelectAllFiltered(currentFiltered);
                    }}
                    className="text-[10px] font-bold text-navy hover:underline cursor-pointer"
                  >
                    Select All in View
                  </button>
                </div>
              </div>
              <Input
                placeholder="Type to filter e.g. Sarees, Shirts, Kurtas, T-Shirts, Lehengas, Spotlight..."
                value={categoryModalSearch}
                onChange={(e) => setCategoryModalSearch(e.target.value)}
                className="rounded-xl text-xs"
              />
            </div>

            {/* Multi-Select Checkboxes List */}
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Matching Store Categories
              </span>
              <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 p-1.5 shadow-inner">
                {flattenedCategories
                  .filter((c: any) => {
                    const matchSearch = categoryModalSearch
                      ? c.breadcrumb
                          .toLowerCase()
                          .includes(categoryModalSearch.toLowerCase().trim())
                      : true;
                    const matchGroup =
                      categoryModalGroup === 'ALL' ? true : c.mainGroupId === categoryModalGroup;
                    return matchSearch && matchGroup;
                  })
                  .map((opt: any) => {
                    const isChecked =
                      selectedCategoryIds.includes(opt.id) ||
                      selectedCategoryIds.includes(opt.slug);

                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-3 p-2.5 rounded-xl cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-orange/5 border border-orange/30 font-bold text-navy'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleCategory(opt.id)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-navy accent-navy cursor-pointer shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-xs leading-snug ${
                              isChecked ? 'text-navy font-bold' : 'text-slate-700 font-medium'
                            }`}
                          >
                            {opt.breadcrumb}
                          </p>
                        </div>
                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                          {opt.mainGroupName || 'Department'}
                        </span>
                      </label>
                    );
                  })}
              </div>
            </div>

            <Button
              type="submit"
              disabled={isMovingCategory || selectedCategoryIds.length === 0}
              className="w-full rounded-full bg-navy hover:bg-navy-hover text-white text-xs font-extrabold mt-4 shadow-md cursor-pointer"
            >
              {isMovingCategory
                ? 'Saving Categories...'
                : `Confirm & Assign (${selectedCategoryIds.length} Selected)`}
            </Button>
          </form>
        </Drawer>
      )}

      {/* Add Product Drawer */}
      {!isSupervisor && (
        <Drawer
          open={isAdding}
          onClose={() => setIsAdding(false)}
          title="Create New Product in Catalog"
          side="right"
        >
          <form onSubmit={handleAddProduct} className="space-y-4 p-2 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Product Title *</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. Royal Silk Handcrafted Saree"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Price (₹) *</label>
              <Input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
                placeholder="4999"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Stock Quantity</label>
              <Input
                type="number"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="20"
              />
            </div>

            {/* Multi-Category Checkbox Selector for New Product */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-700 block">
                  Categories &amp; Garment Departments * ({newProductCategoryIds.length})
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAutoDetectNewProduct}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-orange bg-orange/10 px-2.5 py-0.5 rounded-full hover:bg-orange/20 cursor-pointer border border-orange/30 transition-colors shadow-2xs"
                    title="Auto-detect categories from product title & price"
                  >
                    <Sparkles className="h-3 w-3 text-orange" />⚡ Auto-Detect
                  </button>
                  {newProductCategoryIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setNewProductCategoryIds([])}
                      className="text-[10px] font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              </div>

              {/* Selected Categories Chips */}
              {newProductCategoryIds.length > 0 && (
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 bg-slate-50 border border-slate-200 rounded-xl">
                  {newProductCategoryIds.map((id) => {
                    const found = flattenedCategories.find(
                      (c: any) => c.id === id || c.slug === id,
                    );
                    const label = found ? found.name : id;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-navy text-white text-[10px] font-bold"
                      >
                        <span className="truncate max-w-[120px]">{label}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setNewProductCategoryIds((prev) => prev.filter((catId) => catId !== id))
                          }
                          className="hover:text-orange font-bold ml-0.5 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <Input
                placeholder="Search categories e.g. Sarees, Kurtas, Shirts, T-Shirts..."
                value={newProductCatSearch}
                onChange={(e) => setNewProductCatSearch(e.target.value)}
                className="rounded-xl text-xs"
              />

              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 p-1">
                {flattenedCategories
                  .filter((c: any) =>
                    newProductCatSearch
                      ? c.breadcrumb
                          .toLowerCase()
                          .includes(newProductCatSearch.toLowerCase().trim())
                      : true,
                  )
                  .map((opt: any) => {
                    const isChecked = newProductCategoryIds.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-2.5 p-2 rounded-lg cursor-pointer transition-colors ${
                          isChecked ? 'bg-navy/5 font-bold' : 'hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() =>
                            setNewProductCategoryIds((prev) =>
                              prev.includes(opt.id)
                                ? prev.filter((catId) => catId !== opt.id)
                                : [...prev, opt.id],
                            )
                          }
                          className="mt-0.5 h-3.5 w-3.5 rounded text-navy accent-navy cursor-pointer shrink-0"
                        />
                        <span className="text-xs text-slate-700 flex-1">{opt.breadcrumb}</span>
                      </label>
                    );
                  })}
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Product Image URL</label>
              <Input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <Button
              type="submit"
              disabled={isSubmitting || newProductCategoryIds.length === 0}
              className="w-full rounded-full bg-navy hover:bg-navy-hover text-white text-xs font-extrabold mt-4 shadow-md cursor-pointer"
            >
              {isSubmitting ? 'Publishing...' : 'Save & Publish Product Live'}
            </Button>
          </form>
        </Drawer>
      )}

      {/* Branded Product & Variants Details Drawer */}
      {selectedProductForDetails && (
        <Drawer
          open={Boolean(selectedProductForDetails)}
          onClose={() => setSelectedProductForDetails(null)}
          title="Product & Variant Details"
          side="right"
        >
          <div className="space-y-4 p-2 text-xs">
            {/* Header Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="h-16 w-16 rounded-xl overflow-hidden bg-slate-200 shrink-0 border border-slate-200 relative flex items-center justify-center">
                  {selectedProductForDetails.images &&
                  selectedProductForDetails.images[0]?.imageUrl ? (
                    <Image
                      src={selectedProductForDetails.images[0].imageUrl}
                      alt={selectedProductForDetails.name}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <Tag className="h-6 w-6 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <h3 className="font-extrabold text-navy text-sm sm:text-base line-clamp-2 leading-tight">
                    {selectedProductForDetails.name}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-slate-500">
                      SKU: {selectedProductForDetails.sku}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-extrabold rounded-full border uppercase ${
                        selectedProductForDetails.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-orange/10 text-orange border-orange/30'
                      }`}
                    >
                      {selectedProductForDetails.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Price & Stock Stats */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/80">
                <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Price
                  </span>
                  <span className="font-extrabold text-emerald-700 font-mono text-sm">
                    ₹{Number(selectedProductForDetails.price || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Total Stock
                  </span>
                  <span className="font-extrabold text-navy font-mono text-sm">
                    {selectedProductForDetails.stock} units
                  </span>
                </div>
              </div>
            </div>

            {/* Shop / Merchant Information */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1.5 shadow-2xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Store / Merchant
              </span>
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-navy text-xs">
                  {selectedProductForDetails.shop?.name || 'Jiivaa Store'}
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  Owner: {selectedProductForDetails.shop?.owner?.name || 'Store Admin'}
                </span>
              </div>
            </div>

            {/* Assigned Categories */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-2xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Assigned Categories &amp; Tags
              </span>
              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-navy text-white text-[11px] font-bold">
                  <FolderTree className="h-3 w-3 text-orange" />
                  {selectedProductForDetails.category?.name || 'Primary Category'}
                </span>
                {selectedProductForDetails.metaKeywords &&
                  selectedProductForDetails.metaKeywords
                    .split(',')
                    .map((kw: string) => kw.trim())
                    .filter((kw: string) => kw && kw !== selectedProductForDetails.category?.name)
                    .slice(0, 6)
                    .map((kw: string) => (
                      <span
                        key={kw}
                        className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold border border-slate-200"
                      >
                        {kw}
                      </span>
                    ))}
              </div>
            </div>

            {/* Variants Table */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  SKUs &amp; Product Variants ({selectedProductForDetails.variants?.length || 0})
                </span>
              </div>

              {selectedProductForDetails.variants &&
              selectedProductForDetails.variants.length > 0 ? (
                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto pr-1">
                  {selectedProductForDetails.variants.map((variant: any) => (
                    <div
                      key={variant.id || variant.sku}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          {variant.size && (
                            <span className="px-2 py-0.5 rounded-md bg-navy/5 border border-navy/20 text-navy text-[10px] font-black font-mono">
                              Size: {variant.size}
                            </span>
                          )}
                          {variant.color && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-black">
                              Color: {variant.color}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10px] text-slate-500">
                          SKU: <strong className="text-slate-800">{variant.sku}</strong>
                        </p>
                      </div>

                      <div className="text-right space-y-0.5 shrink-0">
                        <span className="font-extrabold text-emerald-700 font-mono text-xs block">
                          ₹
                          {Number(
                            variant?.price || selectedProductForDetails?.price || 0,
                          ).toLocaleString('en-IN')}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 block">
                          {variant.stock} in stock
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-slate-50 rounded-xl text-center text-slate-500 font-medium text-xs">
                  This product has no sub-variants (Single parent item).
                </div>
              )}
            </div>

            <Button
              onClick={() => setSelectedProductForDetails(null)}
              className="w-full rounded-full bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold mt-2 cursor-pointer"
            >
              Close Details
            </Button>
          </div>
        </Drawer>
      )}
    </div>
  );
}

"""Version 1 API router aggregation."""

from fastapi import APIRouter

from app.api.v1.endpoints import (
    account,
    admin,
    admin_zones,
    auth,
    health,
    orders,
    payments,
    serviceability,
    storefront,
    uploads,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(health.router)
api_router.include_router(serviceability.router)
api_router.include_router(storefront.router)
api_router.include_router(uploads.router)
api_router.include_router(account.router)
api_router.include_router(orders.router)
api_router.include_router(payments.router)
api_router.include_router(admin.router)
api_router.include_router(admin_zones.router)

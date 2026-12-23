"""Signed-in customer profile and saved delivery addresses."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.db_setting import get_db
from app.core.deps import get_current_user
from app.core.zones import DeliveryChecker
from app.models.order import Address
from app.models.user import User
from app.schemas.auth import ProfileUpdateRequest, UserResponse
from app.schemas.commerce import AddressIn, AddressOut

router = APIRouter(tags=["Account"])


@router.get("/me", response_model=UserResponse, summary="Current customer profile")
def me(user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.from_user(user)


@router.patch("/me", response_model=UserResponse, summary="Update name or phone")
def update_me(
    payload: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        user.phone = payload.phone
    db.commit()
    db.refresh(user)
    return UserResponse.from_user(user)


def _out(db: Session, address: Address, checker: DeliveryChecker | None = None) -> AddressOut:
    out = AddressOut.model_validate(address)
    out.delivery = (checker or DeliveryChecker(db)).check(address.latitude, address.longitude)
    out.serviceable = out.delivery.serviceable
    return out


def _owned(db: Session, user: User, address_id: int) -> Address:
    address = db.get(Address, address_id)
    if not address or address.user_id != user.id:
        raise HTTPException(status_code=404, detail="Address not found.")
    return address


def _clear_default(db: Session, user: User) -> None:
    db.execute(update(Address).where(Address.user_id == user.id).values(is_default=False))


@router.get("/addresses", response_model=list[AddressOut], summary="Saved addresses")
def list_addresses(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[AddressOut]:
    rows = db.scalars(
        select(Address)
        .where(Address.user_id == user.id)
        .order_by(Address.is_default.desc(), Address.created_at.desc())
    )
    checker = DeliveryChecker(db)
    return [_out(db, row, checker) for row in rows]


@router.post(
    "/addresses",
    response_model=AddressOut,
    status_code=status.HTTP_201_CREATED,
    summary="Save an address",
)
def create_address(
    payload: AddressIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> AddressOut:
    has_any = db.scalar(select(Address.id).where(Address.user_id == user.id).limit(1))
    make_default = payload.is_default or not has_any
    if make_default:
        _clear_default(db, user)
    address = Address(user_id=user.id, **payload.model_dump(exclude={"is_default"}),
                      is_default=make_default)
    db.add(address)
    if not user.phone:
        user.phone = payload.phone
    db.commit()
    db.refresh(address)
    return _out(db, address)


@router.put("/addresses/{address_id}", response_model=AddressOut, summary="Edit an address")
def update_address(
    address_id: int,
    payload: AddressIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AddressOut:
    address = _owned(db, user, address_id)
    if payload.is_default and not address.is_default:
        _clear_default(db, user)
    for key, value in payload.model_dump(exclude={"is_default"}).items():
        setattr(address, key, value)
    if payload.is_default:
        address.is_default = True
    db.commit()
    db.refresh(address)
    return _out(db, address)


@router.post(
    "/addresses/{address_id}/default", response_model=AddressOut, summary="Make default"
)
def make_default(
    address_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> AddressOut:
    address = _owned(db, user, address_id)
    _clear_default(db, user)
    address.is_default = True
    db.commit()
    db.refresh(address)
    return _out(db, address)


@router.delete(
    "/addresses/{address_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete"
)
def delete_address(
    address_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> None:
    address = _owned(db, user, address_id)
    was_default = address.is_default
    db.delete(address)
    db.flush()
    if was_default:
        replacement = db.scalar(
            select(Address)
            .where(Address.user_id == user.id)
            .order_by(Address.created_at.desc())
            .limit(1)
        )
        if replacement:
            replacement.is_default = True
    db.commit()

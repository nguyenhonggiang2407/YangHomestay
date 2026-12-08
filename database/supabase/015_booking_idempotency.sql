-- Additive retry protection. Apply after 014, before deploying clients sending keys.
-- Existing bookings and the legacy atomic RPC are preserved.
BEGIN;

CREATE TABLE public.booking_requests (
    customer_id BIGINT NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
    idempotency_key UUID NOT NULL,
    request_fingerprint BYTEA NOT NULL CHECK (octet_length(request_fingerprint) = 32),
    booking_id BIGINT NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
    response_snapshot JSONB NOT NULL CHECK (jsonb_typeof(response_snapshot) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (customer_id, idempotency_key),
    UNIQUE (booking_id)
);
COMMENT ON TABLE public.booking_requests IS
    'Successful customer-scoped booking retry receipts; private to the SECURITY DEFINER RPC. No automatic expiry.';
ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.booking_requests FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.create_booking_idempotent(
    p_customer_id BIGINT,
    p_unit_id BIGINT,
    p_check_in DATE,
    p_check_out DATE,
    p_idempotency_key UUID,
    p_adults SMALLINT DEFAULT 1,
    p_children SMALLINT DEFAULT 0,
    p_special_requests TEXT DEFAULT NULL,
    p_promotion_code TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_request public.booking_requests%ROWTYPE;
    v_fingerprint BYTEA;
    v_response JSONB;
    v_special_requests TEXT := nullif(p_special_requests, '');
    v_promotion_code TEXT := nullif(btrim(p_promotion_code), '');
BEGIN
    -- Authentication/authorization remains PHP-session based. Only the backend
    -- service_role may call this RPC, and inactive customers cannot replay receipts.
    IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id = p_customer_id AND status = 'active') THEN
        RAISE EXCEPTION 'Customer not active' USING ERRCODE = 'YB008';
    END IF;
    IF p_idempotency_key IS NULL
       OR p_idempotency_key::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Invalid idempotency key' USING ERRCODE = 'YB010';
    END IF;

    -- Hash the typed server request rather than trusting a client fingerprint.
    -- PostgreSQL's built-in SHA-256 avoids an extension/pgcrypto dependency.
    -- No plaintext special requests or other extra personal data enter the receipt.
    v_fingerprint := sha256(convert_to(jsonb_build_object(
        'version', 1,
        'unit_id', p_unit_id, 'check_in', p_check_in, 'check_out', p_check_out,
        'adults', p_adults, 'children', p_children,
        'special_requests', v_special_requests, 'promotion_code', v_promotion_code
    )::text, 'UTF8'));

    -- A separate lock namespace from the unit lock, always acquired first.
    -- Hash collisions may serialize unrelated keys but cannot merge identities:
    -- lookup and the primary key still compare the full customer UUID pair.
    PERFORM pg_advisory_xact_lock(hashtext('yanghomestay_retry'),
        hashtext(p_customer_id::text || ':' || p_idempotency_key::text));

    SELECT * INTO v_request FROM public.booking_requests
    WHERE customer_id = p_customer_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
        IF v_request.request_fingerprint IS DISTINCT FROM v_fingerprint THEN
            RAISE EXCEPTION 'Idempotency key already used for another request' USING ERRCODE = 'YB009';
        END IF;
        -- An acceptance receipt, not a live booking status endpoint. Price/rule
        -- changes or cancellation never turn a retry into another booking.
        RETURN v_request.response_snapshot;
    END IF;

    -- Reuse the verified unit lock, overlap, capacity, server price and promotion
    -- quota checks. The booking and its receipt commit or roll back together.
    v_response := public.create_booking_atomic(
        p_customer_id, p_unit_id, p_check_in, p_check_out,
        p_adults, p_children, v_special_requests, v_promotion_code
    );
    INSERT INTO public.booking_requests (
        customer_id, idempotency_key, request_fingerprint, booking_id, response_snapshot
    ) VALUES (
        p_customer_id, p_idempotency_key, v_fingerprint, (v_response->>'id')::bigint, v_response
    );
    RETURN v_response;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_booking_idempotent(
    BIGINT, BIGINT, DATE, DATE, UUID, SMALLINT, SMALLINT, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking_idempotent(
    BIGINT, BIGINT, DATE, DATE, UUID, SMALLINT, SMALLINT, TEXT, TEXT
) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
